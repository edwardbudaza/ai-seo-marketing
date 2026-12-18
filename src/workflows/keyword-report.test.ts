import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

// A fake database that records every report write, so tests can assert what the workflow stored.
const updates: Array<Record<string, unknown>> = [];
let storedInput: unknown = { keyword: "accounting software", language: "en", country: "ZA" };

vi.mock("@/lib/db-core", () => ({
  createDb: () => ({
    report: {
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
      },
      findUniqueOrThrow: async () => ({ input: storedInput }),
    },
  }),
}));

import { KeywordReportWorkflow } from "./keyword-report";
import type { KeywordWorkflowParams } from "./params";

/** A stand-in for the Workflows step API: runs callbacks directly and answers or times out each wait. */
function fakeStep(waits: Record<string, "answer" | "timeout">) {
  const names: string[] = [];
  const step = {
    do: async (name: string, a: unknown, b?: unknown) => {
      names.push(name);
      const callback = (typeof a === "function" ? a : b) as () => Promise<unknown>;
      return callback();
    },
    waitForEvent: async (name: string) => {
      names.push(name);
      const engine = name.replace("wait for ", "");
      if (waits[engine] === "timeout") throw new Error("The event wait timed out");
      return { payload: { snapshotId: `sd_${engine}` }, timestamp: new Date(), type: engine };
    },
  } as unknown as WorkflowStep;
  return { step, names };
}

function run(params: KeywordWorkflowParams, step: WorkflowStep) {
  const workflow = new KeywordReportWorkflow({}, { DATABASE_URL: "postgresql://fake" } as never);
  const event = { payload: params, timestamp: new Date(), instanceId: params.reportId } as WorkflowEvent<KeywordWorkflowParams>;
  return workflow.run(event, step);
}

const params: KeywordWorkflowParams = { reportId: "rep_1", engines: ["chatgpt", "google_aimode"] };
const statuses = () => updates.map((u) => u.status).filter(Boolean);

beforeEach(() => {
  updates.length = 0;
  storedInput = { keyword: "accounting software", language: "en", country: "ZA" };
});

describe("KeywordReportWorkflow", () => {
  it("completes with a result when every engine answers", async () => {
    const { step } = fakeStep({ chatgpt: "answer", google_aimode: "answer" });
    const outcome = await run(params, step);

    expect(outcome).toMatchObject({ outcome: "completed", finished: ["chatgpt", "google_aimode"], timedOut: [] });
    expect(statuses()).toEqual(["RUNNING", "COMPLETED"]);

    const last = updates[updates.length - 1];
    expect(last).toMatchObject({ progress: 100, step: "Done", jobRef: "demo:workflow" });
    expect(last.result).toBeTruthy();
    expect(last.completedAt).toBeInstanceOf(Date);
  });

  it("still completes, and says so, when one engine times out", async () => {
    const { step } = fakeStep({ chatgpt: "answer", google_aimode: "timeout" });
    const outcome = await run(params, step);

    expect(outcome).toMatchObject({ outcome: "completed", finished: ["chatgpt"], timedOut: ["google_aimode"] });
    expect(updates[updates.length - 1].step).toBe("Done (1 of 2 engines)");
  });

  it("fails the report when no engine answers, without writing a result", async () => {
    const { step } = fakeStep({ chatgpt: "timeout", google_aimode: "timeout" });
    const outcome = await run(params, step);

    expect(outcome).toMatchObject({ outcome: "failed", timedOut: ["chatgpt", "google_aimode"] });
    expect(statuses()).toEqual(["RUNNING", "FAILED"]);
    expect(updates.some((u) => "result" in u)).toBe(false);
    expect(updates[updates.length - 1].error).toBe("No AI engine returned results in time.");
  });

  it("marks the report failed, then rethrows, on an unexpected error", async () => {
    storedInput = { not: "valid" }; // the saved input no longer parses
    const { step } = fakeStep({ chatgpt: "answer", google_aimode: "answer" });

    await expect(run(params, step)).rejects.toThrow();
    expect(statuses()).toEqual(["RUNNING", "FAILED"]);
    expect(updates[updates.length - 1].error).toBe("The research job failed unexpectedly.");
  });

  it("waits for each engine under its own event type", async () => {
    const { step, names } = fakeStep({ chatgpt: "answer", google_aimode: "answer" });
    await run(params, step);
    expect(names).toContain("wait for chatgpt");
    expect(names).toContain("wait for google_aimode");
  });
});
