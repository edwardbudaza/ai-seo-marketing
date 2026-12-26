import { describe, expect, it, vi } from "vitest";

import { downloadSnapshot, getProgress, triggerSnapshot } from "./client";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("triggerSnapshot", () => {
  it("posts every prompt in one request, with the webhook and its auth header in the query string", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ snapshot_id: "sd_abc" }));
    const inputs = [{ prompt: "one", index: 1 }, { prompt: "two", index: 2 }];

    const id = await triggerSnapshot(
      {
        apiKey: "KEY",
        datasetId: "gd_x",
        inputs,
        endpoint: "https://app.test/api/webhooks/brightdata?report=r1&engine=chatgpt",
        authHeader: "Bearer s3cret",
      },
      fetchMock,
    );

    expect(id).toBe("sd_abc");
    const [url, init] = fetchMock.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/datasets/v3/trigger");
    expect(parsed.searchParams.get("dataset_id")).toBe("gd_x");
    expect(parsed.searchParams.get("endpoint")).toBe("https://app.test/api/webhooks/brightdata?report=r1&engine=chatgpt");
    expect(parsed.searchParams.get("auth_header")).toBe("Bearer s3cret");
    expect(parsed.searchParams.get("include_errors")).toBe("true");
    expect(init.headers.Authorization).toBe("Bearer KEY");
    expect(JSON.parse(init.body)).toEqual(inputs);
  });

  it("fails clearly, without leaking secrets, when Bright Data refuses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("Customer is not active", { status: 403 }));
    const error = await triggerSnapshot(
      { apiKey: "KEY", datasetId: "gd_x", inputs: [], endpoint: "https://a", authHeader: "Bearer s3cret" },
      fetchMock,
    ).catch((e: Error) => e);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("HTTP 403");
    expect((error as Error).message).not.toContain("s3cret");
    expect((error as Error).message).not.toContain("KEY");
  });

  it("rejects a response without a snapshot id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ ok: true }));
    await expect(
      triggerSnapshot({ apiKey: "K", datasetId: "d", inputs: [], endpoint: "e", authHeader: "a" }, fetchMock),
    ).rejects.toThrow("no snapshot_id");
  });
});

describe("getProgress", () => {
  it("returns the status", async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ status: "ready", records: 8, errors: 0 }));
    expect(await getProgress("KEY", "sd_1", fetchMock)).toMatchObject({ status: "ready", records: 8 });
  });
});

describe("downloadSnapshot", () => {
  async function collect(body: string, chunkSize = 7) {
    // Deliver the body in small chunks, so lines are split across reads like a real stream.
    const encoder = new TextEncoder();
    const bytes = encoder.encode(body);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += chunkSize) controller.enqueue(bytes.slice(i, i + chunkSize));
        controller.close();
      },
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response(stream, { status: 200 }));
    const records: unknown[] = [];
    for await (const record of downloadSnapshot("KEY", "sd_1", fetchMock)) records.push(record);
    return { records, fetchMock };
  }

  it("streams one record per line, even when lines are split across chunks", async () => {
    const { records, fetchMock } = await collect('{"a":1}\n{"b":"two"}\n{"c":[3]}');
    expect(records).toEqual([{ a: 1 }, { b: "two" }, { c: [3] }]);
    expect(String(fetchMock.mock.calls[0][0])).toContain("format=ndjson");
  });

  it("skips blank and malformed lines", async () => {
    const { records } = await collect('{"a":1}\n\nnot json\n{"b":2}\n');
    expect(records).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it("decodes characters split across chunks, and accepts Windows line endings", async () => {
    // "é" and the emoji are multi-byte in UTF-8; a 3-byte chunk size splits them mid-character.
    const { records } = await collect('{"name":"café ☕ 🙂"}\r\n{"n":2}\r\n', 3);
    expect(records).toEqual([{ name: "café ☕ 🙂" }, { n: 2 }]);
  });

  it("stays fast on megabyte-long lines delivered in tiny chunks (the shape of a real snapshot)", async () => {
    // 6 lines of about 1 MB in 256-byte chunks. A buffer that is re-scanned for every chunk takes seconds here.
    const filler = "x".repeat(1_000_000);
    const body = Array.from({ length: 6 }, (_, i) => JSON.stringify({ index: i, filler })).join("\n");

    const startedAt = performance.now();
    const { records } = await collect(body, 256);
    const elapsed = performance.now() - startedAt;

    expect(records).toHaveLength(6);
    expect((records[5] as { index: number }).index).toBe(5);
    expect(elapsed).toBeLessThan(1500);
  });

  it("throws on an HTTP error so the workflow step retries", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("nope", { status: 500 }));
    const run = async () => {
      for await (const record of downloadSnapshot("KEY", "sd_1", fetchMock)) void record;
    };
    await expect(run()).rejects.toThrow("HTTP 500");
  });
});
