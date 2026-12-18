import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";

import type { Prisma } from "@/generated/prisma/client";
import { createDb } from "@/lib/db-core";
import { buildDemoKeywordReport } from "@/lib/keyword/demo-report";
import { keywordInputSchema } from "@/lib/keyword/schema";

import type { WorkflowEnv } from "./env";
import { vendorEventType, type KeywordWorkflowParams, type VendorEventPayload } from "./params";

// Database writes are cheap and safe to repeat, so they retry a few times.
const DB_STEP = {
  retries: { limit: 3, delay: "5 seconds", backoff: "exponential" },
  timeout: "1 minute",
} as const;

// Bright Data runs took 2 to 3 minutes in testing; this leaves a wide margin.
const VENDOR_TIMEOUT = "20 minutes";

type ReportUpdate = Prisma.ReportUpdateInput;

/**
 * One keyword report, from request to result.
 *
 * Today the vendor part is a stub: the workflow waits for one event per engine (sent by the webhook route)
 * and then writes a placeholder result. feature/10b replaces the stub with the real Bright Data triggers
 * and analysis; the shape of this workflow stays the same.
 */
export class KeywordReportWorkflow extends WorkflowEntrypoint<WorkflowEnv, KeywordWorkflowParams> {
  async run(event: WorkflowEvent<KeywordWorkflowParams>, step: WorkflowStep) {
    const { reportId, engines } = event.payload;

    // A fresh Prisma client for each write: nothing is shared between steps.
    const mark = (name: string, data: ReportUpdate | (() => ReportUpdate)) =>
      step.do(name, DB_STEP, async () => {
        await createDb(this.env.DATABASE_URL).report.update({
          where: { id: reportId },
          data: typeof data === "function" ? data() : data,
        });
        return { ok: true as const };
      });

    try {
      await mark("mark running", { status: "RUNNING", progress: 10, step: "Starting research" });

      // feature/10b: trigger one Bright Data snapshot per engine here, with all prompts inside it.
      await mark("engines started", {
        progress: 20,
        step: `Waiting for ${engines.length} AI engines`,
      });

      // All engines in parallel. One engine failing or timing out doesn't sink the report.
      const waits = await Promise.allSettled(
        engines.map((engine) =>
          step.waitForEvent<VendorEventPayload>(`wait for ${engine}`, {
            type: vendorEventType(engine),
            timeout: VENDOR_TIMEOUT,
          }),
        ),
      );
      const finished = engines.filter((_, i) => waits[i].status === "fulfilled");
      const timedOut = engines.filter((_, i) => waits[i].status === "rejected");

      if (finished.length === 0) {
        await mark("mark failed: no engine answered", {
          status: "FAILED",
          step: "Stopped",
          error: "No AI engine returned results in time.",
        });
        return { outcome: "failed" as const, finished, timedOut };
      }

      await mark("analysing", { progress: 80, step: "Analysing sources" });

      const rawInput = await step.do("read input", DB_STEP, async () => {
        const row = await createDb(this.env.DATABASE_URL).report.findUniqueOrThrow({
          where: { id: reportId },
          select: { input: true },
        });
        return JSON.stringify(row.input);
      });
      const input = keywordInputSchema.parse(JSON.parse(rawInput));

      // feature/10b: replace this placeholder with the real analysis of the engines' answers.
      await mark("complete (placeholder analysis)", () => ({
        status: "COMPLETED",
        progress: 100,
        step: finished.length === engines.length ? "Done" : `Done (${finished.length} of ${engines.length} engines)`,
        completedAt: new Date(),
        jobRef: "demo:workflow",
        result: buildDemoKeywordReport(input) as Prisma.InputJsonObject,
      }));

      return { outcome: "completed" as const, finished, timedOut };
    } catch (error) {
      // The report must never stay "running" because a step threw.
      await mark("mark failed: unexpected error", {
        status: "FAILED",
        step: "Stopped",
        error: "The research job failed unexpectedly.",
      }).catch(() => undefined);
      throw error;
    }
  }
}
