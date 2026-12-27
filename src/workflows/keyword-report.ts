import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";

import { analyzeAnswers } from "@/lib/analysis/analyze";
import { downloadSnapshot, getProgress, triggerSnapshot } from "@/lib/brightdata/client";
import type { Prisma } from "@/generated/prisma/client";
import { createDb } from "@/lib/db-core";
import type { EngineId } from "@/lib/engines/ids";
import { buildPrompts, type ResearchPrompt } from "@/lib/engines/prompts";
import { ENGINES } from "@/lib/engines/registry";
import type { NormalizedAnswer } from "@/lib/engines/types";
import { keywordInputSchema, type Coverage, type KeywordInput } from "@/lib/keyword/schema";

import type { WorkflowEnv } from "./env";
import { isCancellation } from "./errors";
import { vendorEventType, type KeywordWorkflowParams, type VendorEventPayload } from "./params";

// Database writes are cheap and safe to repeat, so they retry a few times.
const DB_STEP = {
  retries: { limit: 3, delay: "5 seconds", backoff: "exponential" },
  timeout: "1 minute",
} as const;

// Starting a snapshot costs money, so it retries less.
const START_STEP = {
  retries: { limit: 2, delay: "10 seconds", backoff: "exponential" },
  timeout: "2 minutes",
} as const;

// A snapshot can be large (about 25 MB for 8 prompts), so downloads get longer and more patient retries.
const DOWNLOAD_STEP = {
  retries: { limit: 3, delay: "20 seconds", backoff: "exponential" },
  timeout: "5 minutes",
} as const;

// Real runs took 2 to 3 minutes. If the notification hasn't arrived after this, we ask Bright Data directly.
const VENDOR_WAIT = "12 minutes";

type ReportUpdate = Prisma.ReportUpdateInput;
type Mark = (name: string, data: ReportUpdate | (() => ReportUpdate)) => Promise<unknown>;
type EngineOutcome = { engine: EngineId; status: Coverage["status"]; answers: NormalizedAnswer[] };

/**
 * One keyword report, from request to result:
 *  1. start one Bright Data snapshot per engine (all prompts inside it)
 *  2. wait for each engine's notification, in parallel, falling back to asking Bright Data if it never comes
 *  3. download each finished snapshot as a stream, keeping only the compact normalised answers
 *  4. keep that evidence in R2, analyse it, and save the report
 * An engine that fails or times out doesn't sink the report: it completes from the others and says so.
 */
export class KeywordReportWorkflow extends WorkflowEntrypoint<WorkflowEnv, KeywordWorkflowParams> {
  async run(event: WorkflowEvent<KeywordWorkflowParams>, step: WorkflowStep) {
    const { reportId, engines } = event.payload;

    // A fresh Prisma client for each write: nothing is shared between steps.
    const mark: Mark = (name, data) =>
      step.do(name, DB_STEP, async () => {
        await createDb(this.env.DATABASE_URL).report.update({
          where: { id: reportId },
          data: typeof data === "function" ? data() : data,
        });
        return { ok: true as const };
      });

    try {
      await mark("mark running", { status: "RUNNING", progress: 5, step: "Preparing the search" });

      const rawInput = await step.do("read input", DB_STEP, async () => {
        const row = await createDb(this.env.DATABASE_URL).report.findUniqueOrThrow({
          where: { id: reportId },
          select: { input: true },
        });
        return JSON.stringify(row.input);
      });
      const input = keywordInputSchema.parse(JSON.parse(rawInput));
      const prompts = buildPrompts(input);

      // 1. Start the engines. Each has its own step, so a retry never starts (and bills) the other one again.
      const started = await Promise.all(
        engines.map((engine) => this.startEngine(step, engine, reportId, input, prompts)),
      );
      const running = started.filter((item) => item.snapshotId !== null);

      if (running.length === 0) {
        await mark("mark failed: nothing started", {
          status: "FAILED",
          step: "Stopped",
          error: "We couldn't start any AI engine.",
        });
        return { outcome: "failed" as const, reason: "nothing started" };
      }

      await mark("record snapshots", {
        progress: 15,
        step: `Waiting for ${running.length} AI engine${running.length === 1 ? "" : "s"}`,
        jobRef: `bd:${running.map((item) => `${item.engine}=${item.snapshotId}`).join(",")}`,
      });

      // 2 and 3. Wait for and download each engine, in parallel.
      const outcomes: EngineOutcome[] = await Promise.all(
        started.map((item) =>
          item.snapshotId
            ? this.collectEngine(step, item.engine, item.snapshotId)
            : Promise.resolve<EngineOutcome>({ engine: item.engine, status: "failed", answers: [] }),
        ),
      );

      const coverage: Coverage[] = outcomes.map((outcome) => ({
        engine: outcome.engine,
        label: ENGINES[outcome.engine].label,
        status: outcome.status,
        prompts: outcome.answers.length,
        citations: outcome.answers.reduce((sum, answer) => sum + answer.citations.length, 0),
      }));
      const answers = outcomes.flatMap((outcome) => outcome.answers);

      if (answers.length === 0) {
        await mark("mark failed: no results", {
          status: "FAILED",
          step: "Stopped",
          error: "No AI engine returned usable results in time.",
        });
        return { outcome: "failed" as const, reason: "no results", coverage };
      }
      if (coverage.every((item) => item.citations === 0)) {
        await mark("mark failed: no sources", {
          status: "FAILED",
          step: "Stopped",
          error: "The AI engines returned no cited sources for this keyword.",
        });
        return { outcome: "failed" as const, reason: "no sources", coverage };
      }

      await mark("analysing", { progress: 85, step: "Analysing sources" });

      // 4. Keep the compact evidence, then analyse it.
      try {
        await step.do("save evidence", DB_STEP, async () => {
          await this.env.EVIDENCE_BUCKET.put(
            `reports/${reportId}/evidence.json`,
            JSON.stringify({ input, prompts, coverage, answers }),
            { httpMetadata: { contentType: "application/json" } },
          );
          return { ok: true as const };
        });
      } catch (error) {
        if (isCancellation(error)) throw error;
        // The scrape is already paid for and the report is the product, so a failed save must not fail it.
        console.error("Could not save evidence", { reportId, error: String(error) });
      }

      const report = analyzeAnswers({ answers, prompts, input, coverage });
      const okCount = coverage.filter((item) => item.status === "ok").length;

      await mark("complete", () => ({
        status: "COMPLETED",
        progress: 100,
        step: okCount === engines.length ? "Done" : `Done (${okCount} of ${engines.length} engines)`,
        completedAt: new Date(),
        resultVersion: 2,
        result: report as unknown as Prisma.InputJsonObject,
      }));

      return { outcome: "completed" as const, coverage };
    } catch (error) {
      // The engine is putting the workflow to sleep, not failing it: leave the report alone and let it replay.
      if (isCancellation(error)) throw error;

      // The report must never stay "running" because a step threw.
      await mark("mark failed: unexpected error", {
        status: "FAILED",
        step: "Stopped",
        error: "The research job failed unexpectedly.",
      }).catch(() => undefined);
      throw error;
    }
  }

  /** Starts one engine's snapshot. Returns null for the snapshot when it couldn't be started. */
  private async startEngine(
    step: WorkflowStep,
    engine: EngineId,
    reportId: string,
    input: KeywordInput,
    prompts: ResearchPrompt[],
  ): Promise<{ engine: EngineId; snapshotId: string | null }> {
    const definition = ENGINES[engine];
    try {
      const snapshotId = await step.do(`start ${engine}`, START_STEP, async () => {
        const endpoint = `${this.env.PUBLIC_BASE_URL}/api/webhooks/brightdata?${new URLSearchParams({ report: reportId, engine })}`;
        return triggerSnapshot({
          apiKey: this.env.BRIGHTDATA_API_KEY,
          datasetId: definition.datasetId,
          inputs: prompts.map((prompt) =>
            definition.buildInput({
              prompt: prompt.text,
              index: prompt.index,
              country: input.country,
              language: input.language,
            }),
          ),
          endpoint,
          authHeader: `Bearer ${this.env.BRIGHTDATA_WEBHOOK_SECRET}`,
        });
      });
      return { engine, snapshotId };
    } catch (error) {
      if (isCancellation(error)) throw error;
      console.error("Could not start engine", { engine, error: String(error) });
      return { engine, snapshotId: null };
    }
  }

  /** Waits for one engine, then downloads its answers. Never throws: a failure becomes that engine's status. */
  private async collectEngine(step: WorkflowStep, engine: EngineId, snapshotId: string): Promise<EngineOutcome> {
    const definition = ENGINES[engine];
    try {
      try {
        await step.waitForEvent<VendorEventPayload>(`wait for ${engine}`, {
          type: vendorEventType(engine),
          timeout: VENDOR_WAIT,
        });
      } catch (error) {
        // A cancellation is the engine putting us to sleep, not a timeout: let it propagate.
        if (isCancellation(error)) throw error;

        // No notification in time. The webhook may have been lost, so ask Bright Data directly.
        const progress = await step.do(`check ${engine} progress`, DB_STEP, async () => {
          const result = await getProgress(this.env.BRIGHTDATA_API_KEY, snapshotId);
          return { status: result.status };
        });
        if (progress.status === "failed") return { engine, status: "failed", answers: [] };
        if (progress.status !== "ready") return { engine, status: "timed_out", answers: [] };
      }

      const answers = await step.do(`download ${engine}`, DOWNLOAD_STEP, async () => {
        const collected: NormalizedAnswer[] = [];
        for await (const record of downloadSnapshot(this.env.BRIGHTDATA_API_KEY, snapshotId)) {
          const normalized = definition.normalize(record);
          if (normalized) collected.push(normalized);
        }
        // An empty result usually means the snapshot isn't fully built yet, so let the step retry.
        if (collected.length === 0) throw new Error(`Snapshot ${snapshotId} had no usable records`);
        return collected;
      });
      return { engine, status: "ok", answers };
    } catch (error) {
      if (isCancellation(error)) throw error;
      console.error("Engine failed", { engine, snapshotId, error: String(error) });
      return { engine, status: "failed", answers: [] };
    }
  }
}
