import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Prisma } from "@/generated/prisma/client";

import { getDb } from "@/lib/db";

import { buildDemoKeywordReport } from "./demo-report";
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
export function startKeywordJob(reportId: string, input: KeywordInput) {
  try {
    getCloudflareContext().ctx.waitUntil(runDemoJob(reportId, input));
  } catch {
    // Not inside a Cloudflare request context (for example, a plain Node process)
    void runDemoJob(reportId, input);
  }
}
