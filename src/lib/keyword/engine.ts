import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { Prisma } from "@/generated/prisma/client";

import { getDb } from "@/lib/db";
import { ENGINE_IDS } from "@/lib/engines/ids";
import { getWorkflowBinding } from "@/workflows/client";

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
// brightdata mode: hand the report to its workflow, which does the rest.
async function startWorkflow(reportId: string) {
  const db = getDb();
  const fail = (message: string) =>
    db.report
      .update({
        where: { id: reportId },
        data: { status: "FAILED", step: "Stopped", error: message },
      })
      .catch((error: unknown) => console.error("Could not fail report", { reportId, error }));

  const workflow = getWorkflowBinding();
  if (!workflow) {
    await fail("The research workflow isn't configured for this environment.");
    return;
  }

  try {
    // The report ID is the instance ID, so starting the same report twice can't run it twice.
    await workflow.create({ id: reportId, params: { reportId, engines: [...ENGINE_IDS] } });
  } catch (error) {
    if (String(error).includes("instance.already_exists")) return;
    console.error("Could not start the workflow", { reportId, error });
    await fail("We couldn't start the research job.");
  }
}

export function startKeywordJob(reportId: string, input: KeywordInput) {
  const job =
    getEngineMode() === "brightdata"
      ? startWorkflow(reportId)
      : runDemoJob(reportId, input);

  try {
    getCloudflareContext().ctx.waitUntil(job);
  } catch {
    // Not inside a Cloudflare request context (for example, a plain Node process).
    // The job is already running; there is nothing left to hand over.
    void job;
  }
}
