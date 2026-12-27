import { beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkflowEvent, WorkflowStep } from "cloudflare:workers";

// ---- Fakes: the database, Bright Data and the evidence bucket ----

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

const triggerSnapshot = vi.fn();
const getProgress = vi.fn();
const downloads = new Map<string, unknown[] | Error>();

vi.mock("@/lib/brightdata/client", () => ({
  triggerSnapshot: (...args: unknown[]) => triggerSnapshot(...args),
  getProgress: (...args: unknown[]) => getProgress(...args),
  downloadSnapshot: async function* (_key: string, snapshotId: string) {
    const result = downloads.get(snapshotId);
    if (result instanceof Error) throw result;
    for (const record of result ?? []) yield record;
  },
}));

import { KeywordReportWorkflow } from "./keyword-report";
import type { KeywordWorkflowParams } from "./params";

// Records shaped like Bright Data's, with the fields the normalisers read.
const chatGptRecords = [1, 2].map((index) => ({
  prompt: `prompt ${index}`,
  index,
  answer_text_markdown: "Xero and Sage are popular.",
  citations: [
    { url: "https://www.xero.com/za/?utm_source=chatgpt.com", title: "Xero", cited: true },
    { url: "https://reddit.com/r/southafrica/x", title: "Reddit", cited: true },
  ],
  search_sources: [],
}));
const aiModeRecords = [1, 2].map((index) => ({
  prompt: `prompt ${index}`,
  index,
  answer_text_markdown: "Sage is another option.",
  citations: [{ url: "https://www.sage.com/en-za/", title: "Sage", cited: true }],
  links_attached: [],
}));

const puts: Array<{ key: string; body: string }> = [];
const env = {
  DATABASE_URL: "postgresql://fake",
  BRIGHTDATA_API_KEY: "BD_KEY",
  BRIGHTDATA_WEBHOOK_SECRET: "hook-secret",
  PUBLIC_BASE_URL: "https://app.test",
  EVIDENCE_BUCKET: { put: async (key: string, body: string) => void puts.push({ key, body }) },
};

/** A stand-in for the Workflows step API: runs callbacks directly and answers or times out each wait. */
function fakeStep(
  waits: Record<string, "answer" | "timeout" | "cancel">,
  failures: Record<string, Error> = {},
) {
  const names: string[] = [];
  const step = {
    do: async (name: string, a: unknown, b?: unknown) => {
      names.push(name);
      if (failures[name]) throw failures[name];
      const callback = (typeof a === "function" ? a : b) as () => Promise<unknown>;
      return callback();
    },
    waitForEvent: async (name: string) => {
      names.push(name);
      const engine = name.replace("wait for ", "");
      if (waits[engine] === "timeout") throw new Error("WorkflowTimeoutError: Execution timed out after 720000ms");
      if (waits[engine] === "cancel") throw new Error("RPC stub used after being disposed.");
      return { payload: { snapshotId: `sd_${engine}` }, timestamp: new Date(), type: engine };
    },
  } as unknown as WorkflowStep;
  return { step, names };
}

function run(step: WorkflowStep, engines: KeywordWorkflowParams["engines"] = ["chatgpt", "google_aimode"]) {
  const workflow = new KeywordReportWorkflow({}, env as never);
  const params: KeywordWorkflowParams = { reportId: "rep_1", engines };
  const event = { payload: params, timestamp: new Date(), instanceId: "rep_1" } as WorkflowEvent<KeywordWorkflowParams>;
  return workflow.run(event, step);
}

const statuses = () => updates.map((u) => u.status).filter(Boolean);
const last = () => updates[updates.length - 1];

beforeEach(() => {
  updates.length = 0;
  puts.length = 0;
  downloads.clear();
  triggerSnapshot.mockReset().mockImplementation(async ({ datasetId }: { datasetId: string }) =>
    datasetId === "gd_m7aof0k82r803d5bjm" ? "sd_chatgpt" : "sd_google_aimode",
  );
  getProgress.mockReset().mockResolvedValue({ status: "running" });
  downloads.set("sd_chatgpt", chatGptRecords);
  downloads.set("sd_google_aimode", aiModeRecords);
  storedInput = { keyword: "accounting software", language: "en", country: "ZA" };
});

describe("KeywordReportWorkflow: the normal path", () => {
  it("starts one snapshot per engine with every prompt, and a webhook that names the report and engine", async () => {
    await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);

    expect(triggerSnapshot).toHaveBeenCalledTimes(2);
    const chatgpt = triggerSnapshot.mock.calls.map((c) => c[0]).find((c) => c.datasetId === "gd_m7aof0k82r803d5bjm");
    expect(chatgpt.inputs).toHaveLength(8);
    expect(chatgpt.inputs[0]).toMatchObject({ web_search: true, require_sources: true, country: "ZA", index: 1 });
    const endpoint = new URL(chatgpt.endpoint);
    expect(endpoint.origin + endpoint.pathname).toBe("https://app.test/api/webhooks/brightdata");
    expect(Object.fromEntries(endpoint.searchParams)).toEqual({ report: "rep_1", engine: "chatgpt" });
    expect(chatgpt.authHeader).toBe("Bearer hook-secret");
  });

  it("completes with a version 2 result, full coverage, and saved evidence", async () => {
    const outcome = await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);

    expect(outcome).toMatchObject({ outcome: "completed" });
    expect(statuses()).toEqual(["RUNNING", "COMPLETED"]);
    expect(last()).toMatchObject({ progress: 100, step: "Done", resultVersion: 2 });

    const result = last().result as { coverage: Array<{ engine: string; status: string; citations: number }>; domains: unknown[] };
    expect(result.coverage.map((c) => [c.engine, c.status, c.citations])).toEqual([
      ["chatgpt", "ok", 4],
      ["google_aimode", "ok", 2],
    ]);
    expect(result.domains.length).toBeGreaterThan(0);

    expect(puts).toHaveLength(1);
    expect(puts[0].key).toBe("reports/rep_1/evidence.json");
    expect(JSON.parse(puts[0].body)).toMatchObject({ coverage: expect.any(Array), answers: expect.any(Array) });
  });

  it("records the snapshot ids on the report", async () => {
    await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);
    const record = updates.find((u) => u.jobRef);
    expect(record?.jobRef).toBe("bd:chatgpt=sd_chatgpt,google_aimode=sd_google_aimode");
  });
});

describe("KeywordReportWorkflow: when things go wrong", () => {
  it("still completes, and says so, when one engine never answers", async () => {
    await run(fakeStep({ chatgpt: "answer", google_aimode: "timeout" }).step);

    expect(statuses()).toEqual(["RUNNING", "COMPLETED"]);
    expect(last().step).toBe("Done (1 of 2 engines)");
    const result = last().result as { coverage: Array<{ engine: string; status: string }> };
    expect(result.coverage.find((c) => c.engine === "google_aimode")?.status).toBe("timed_out");
  });

  it("recovers a lost webhook by asking Bright Data, when the snapshot is in fact ready", async () => {
    getProgress.mockResolvedValue({ status: "ready" });
    await run(fakeStep({ chatgpt: "answer", google_aimode: "timeout" }).step);

    expect(getProgress).toHaveBeenCalledWith("BD_KEY", "sd_google_aimode");
    const result = last().result as { coverage: Array<{ engine: string; status: string }> };
    expect(result.coverage.every((c) => c.status === "ok")).toBe(true);
    expect(last().step).toBe("Done");
  });

  it("reports a failed vendor run as failed, not as a timeout", async () => {
    getProgress.mockResolvedValue({ status: "failed" });
    await run(fakeStep({ chatgpt: "answer", google_aimode: "timeout" }).step);
    const result = last().result as { coverage: Array<{ engine: string; status: string }> };
    expect(result.coverage.find((c) => c.engine === "google_aimode")?.status).toBe("failed");
  });

  it("completes from one engine when the other can't be started", async () => {
    triggerSnapshot.mockImplementation(async ({ datasetId }: { datasetId: string }) => {
      if (datasetId === "gd_mcswdt6z2elth3zqr2") throw new Error("Bright Data trigger failed: HTTP 500");
      return "sd_chatgpt";
    });
    await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);

    expect(statuses()).toEqual(["RUNNING", "COMPLETED"]);
    const result = last().result as { coverage: Array<{ engine: string; status: string }> };
    expect(result.coverage.find((c) => c.engine === "google_aimode")?.status).toBe("failed");
  });

  it("fails the report when no engine can be started", async () => {
    triggerSnapshot.mockRejectedValue(new Error("Bright Data trigger failed: HTTP 403"));
    const outcome = await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);

    expect(outcome).toMatchObject({ outcome: "failed" });
    expect(statuses()).toEqual(["RUNNING", "FAILED"]);
    expect(last().error).toBe("We couldn't start any AI engine.");
    expect(puts).toHaveLength(0);
  });

  it("treats an engine whose download fails or is empty as failed", async () => {
    downloads.set("sd_google_aimode", new Error("HTTP 500"));
    downloads.set("sd_chatgpt", chatGptRecords);
    await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);
    const result = last().result as { coverage: Array<{ engine: string; status: string }> };
    expect(result.coverage.find((c) => c.engine === "google_aimode")?.status).toBe("failed");

    downloads.set("sd_google_aimode", [{ error: "dead page", input: {} }]); // only error records
    updates.length = 0;
    await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);
    expect((last().result as { coverage: Array<{ engine: string; status: string }> }).coverage.find((c) => c.engine === "google_aimode")?.status).toBe("failed");
  });

  it("fails the report, without saving evidence, when nothing usable comes back", async () => {
    downloads.set("sd_chatgpt", []);
    downloads.set("sd_google_aimode", []);
    await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);

    expect(statuses()).toEqual(["RUNNING", "FAILED"]);
    expect(last().error).toBe("No AI engine returned usable results in time.");
    expect(puts).toHaveLength(0);
  });

  it("fails the report when the answers contain no cited sources at all", async () => {
    const noSources = [{ prompt: "p", index: 1, answer_text_markdown: "No idea.", citations: [], search_sources: [] }];
    downloads.set("sd_chatgpt", noSources);
    downloads.set("sd_google_aimode", [{ prompt: "p", index: 1, citations: [], links_attached: [] }]);
    await run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step);

    expect(statuses()).toEqual(["RUNNING", "FAILED"]);
    expect(last().error).toBe("The AI engines returned no cited sources for this keyword.");
    expect(puts).toHaveLength(0);
  });

  it("marks the report failed, then rethrows, on an unexpected error", async () => {
    storedInput = { not: "valid" };
    await expect(run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }).step)).rejects.toThrow();

    expect(statuses()).toEqual(["RUNNING", "FAILED"]);
    expect(last().error).toBe("The research job failed unexpectedly.");
    expect(triggerSnapshot).not.toHaveBeenCalled();
  });

  it("waits for each engine under its own event name", async () => {
    const { step, names } = fakeStep({ chatgpt: "answer", google_aimode: "answer" });
    await run(step);
    expect(names).toEqual(expect.arrayContaining(["start chatgpt", "start google_aimode", "wait for chatgpt", "wait for google_aimode", "download chatgpt", "download google_aimode", "save evidence"]));
  });
});

describe("KeywordReportWorkflow: when the engine puts the workflow to sleep", () => {
  const disposed = () => new Error("RPC stub used after being disposed.");

  it("lets a cancelled wait propagate, without marking anything failed or checking progress", async () => {
    // The engine cancels the invocation while it waits for the vendor; the pending waits reject.
    await expect(run(fakeStep({ chatgpt: "cancel", google_aimode: "cancel" }).step)).rejects.toThrow("disposed");

    expect(statuses()).toEqual(["RUNNING"]); // nothing was written as failed or completed
    expect(getProgress).not.toHaveBeenCalled();
    expect(puts).toHaveLength(0);
  });

  it("does not treat a cancelled wait as a timeout even when the other engine answered", async () => {
    await expect(run(fakeStep({ chatgpt: "answer", google_aimode: "cancel" }).step)).rejects.toThrow("disposed");
    expect(statuses()).toEqual(["RUNNING"]);
    expect(getProgress).not.toHaveBeenCalled();
  });

  it("lets cancellation propagate from the other steps too", async () => {
    for (const stepName of ["start chatgpt", "download chatgpt", "save evidence", "analysing"]) {
      updates.length = 0;
      puts.length = 0;
      await expect(
        run(fakeStep({ chatgpt: "answer", google_aimode: "answer" }, { [stepName]: disposed() }).step),
      ).rejects.toThrow("disposed");
      expect(statuses()).not.toContain("FAILED");
      expect(statuses()).not.toContain("COMPLETED");
    }
  });

  it("still treats a genuine timeout as a timeout", async () => {
    await run(fakeStep({ chatgpt: "answer", google_aimode: "timeout" }).step);
    expect(getProgress).toHaveBeenCalledWith("BD_KEY", "sd_google_aimode");
    expect(statuses()).toEqual(["RUNNING", "COMPLETED"]);
  });
});

describe("KeywordReportWorkflow: evidence is not the product", () => {
  it("still completes the report when saving the evidence fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const outcome = await run(
      fakeStep({ chatgpt: "answer", google_aimode: "answer" }, { "save evidence": new Error("R2 is unavailable") }).step,
    );

    expect(outcome).toMatchObject({ outcome: "completed" });
    expect(statuses()).toEqual(["RUNNING", "COMPLETED"]);
    expect(last()).toMatchObject({ progress: 100, resultVersion: 2 });
    expect(logged).toHaveBeenCalledWith("Could not save evidence", expect.objectContaining({ reportId: "rep_1" }));
    logged.mockRestore();
  });
});
