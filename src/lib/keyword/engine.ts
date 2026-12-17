import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Prisma } from "@/generated/prisma/client";

import { getDb } from "@/lib/db";

import { buildDemoKeywordReport } from "./demo-report";
import { getEngineMode } from "./engine-mode";
import type { KeywordInput } from "./schema";

const STEPS = [
  { progress: 15, step: "Preparing the search" },
  { progress: 40, step: "Collecting AI answers and their sources" },
  { progress: 65, step: "Grouping sources and competitors" },
  { progress: 85, step: "Scoring opportunities" },
];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runDemoJob(reportId: string, input: KeywordInput) {
  const db = getDb();
  try {
    await db.report.update({ where: { id: reportId }, data: { status: "RUNNING" } });

    for (const { progress, step } of STEPS) {
      await sleep(1500);
      await db.report.update({ where: { id: reportId }, data: { progress, step } });
    }

    await sleep(1500);
    await db.report.update({
      where: { id: reportId },
      data: {
        status: "COMPLETED",
        progress: 100,
        step: "Done",
        result: buildDemoKeywordReport(input) as Prisma.InputJsonObject,
        completedAt: new Date(),
      },
    });
  } catch (error) {
    console.error("Demo keyword job failed", { reportId, error });
    await db.report
      .update({
        where: { id: reportId },
        data: { status: "FAILED", step: "Stopped", error: "The research job failed." },
      })
      .catch(() => {});
  }
}

/**
 * The seam between the UI and the data pipeline. The API calls this and nothing else.
 * Phase 10 replaces the body with the real job; callers don't change.
 *
 * waitUntil keeps the Worker alive after the response is sent, so the job can finish.
 */
// Placeholder for the live engine (feature/10). It fails the report clearly instead of faking data.
async function runUnavailableJob(reportId: string) {
  const db = getDb();
  await db.report
    .update({
      where: { id: reportId },
      data: {
        status: "FAILED",
        step: "Stopped",
        error: "The live research engine isn't connected yet.",
      },
    })
    .catch((error: unknown) => console.error("Could not fail report", { reportId, error }));
}

export function startKeywordJob(reportId: string, input: KeywordInput) {
  const job =
    getEngineMode() === "brightdata"
      ? runUnavailableJob(reportId)
      : runDemoJob(reportId, input);

  try {
    getCloudflareContext().ctx.waitUntil(job);
  } catch {
    // Not inside a Cloudflare request context (for example, a plain Node process).
    // The job is already running; there is nothing left to hand over.
    void job;
  }
}
