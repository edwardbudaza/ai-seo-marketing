import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendEvent = vi.fn();
const get = vi.fn();
let binding: { get: typeof get } | null = null;

vi.mock("@/workflows/client", () => ({ getWorkflowBinding: () => binding }));

import { POST } from "./route";

const SECRET = "test-secret";
const url = (query = "report=rep_1&engine=chatgpt") => `https://app.test/api/webhooks/brightdata?${query}`;

function request(options: { query?: string; auth?: string | null; body?: unknown } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.auth !== null) headers.authorization = options.auth ?? `Bearer ${SECRET}`;
  return new Request(url(options.query), {
    method: "POST",
    headers,
    body: JSON.stringify(options.body ?? { snapshot_id: "sd_123" }),
  });
}

beforeEach(() => {
  vi.stubEnv("BRIGHTDATA_WEBHOOK_SECRET", SECRET);
  sendEvent.mockReset().mockResolvedValue(undefined);
  get.mockReset().mockResolvedValue({ sendEvent });
  binding = { get };
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/webhooks/brightdata", () => {
  it("forwards a valid notification to the waiting workflow instance", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(get).toHaveBeenCalledWith("rep_1");
    expect(sendEvent).toHaveBeenCalledWith({ type: "vendor-done-chatgpt", payload: { snapshotId: "sd_123" } });
  });

  it("rejects a missing or wrong secret before touching the workflow", async () => {
    expect((await POST(request({ auth: null }))).status).toBe(401);
    expect((await POST(request({ auth: "Bearer wrong" }))).status).toBe(401);
    expect(get).not.toHaveBeenCalled();
  });

  it("is unavailable, not open, when no secret is configured", async () => {
    vi.stubEnv("BRIGHTDATA_WEBHOOK_SECRET", "");
    expect((await POST(request())).status).toBe(503);
    expect(get).not.toHaveBeenCalled();
  });

  it("rejects unknown engines and malformed bodies", async () => {
    expect((await POST(request({ query: "report=rep_1&engine=perplexity" }))).status).toBe(400);
    expect((await POST(request({ query: "engine=chatgpt" }))).status).toBe(400);
    expect((await POST(request({ body: { nothing: true } }))).status).toBe(400);
  });

  it("acknowledges an unknown report so the sender stops retrying", async () => {
    get.mockRejectedValue(new Error("instance.not_found"));
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ignored: true });
  });

  it("returns an error status when delivery fails for another reason, so the sender retries", async () => {
    sendEvent.mockRejectedValue(new Error("boom"));
    expect((await POST(request())).status).toBe(502);
  });

  it("is unavailable when the workflow binding is missing", async () => {
    binding = null;
    expect((await POST(request())).status).toBe(503);
  });
});
