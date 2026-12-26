import { z } from "zod";

import type { EngineInput } from "@/lib/engines/types";

const BASE_URL = "https://api.brightdata.com/datasets/v3";

type FetchLike = typeof fetch;

function headers(apiKey: string) {
  return { Authorization: `Bearer ${apiKey}` };
}

/** Errors never include the API key or the webhook secret, only the status and a short body excerpt. */
async function failure(action: string, response: Response) {
  const excerpt = (await response.text().catch(() => "")).slice(0, 200);
  return new Error(`Bright Data ${action} failed: HTTP ${response.status} ${excerpt}`.trim());
}

const triggerResponse = z.object({ snapshot_id: z.string().min(1) });

/**
 * Starts one collection (one snapshot) with every prompt for one engine inside it.
 * When it finishes, Bright Data POSTs the data to `endpoint` with `authHeader` as the Authorization header.
 * Returns the snapshot ID.
 */
export async function triggerSnapshot(
  options: {
    apiKey: string;
    datasetId: string;
    inputs: EngineInput[];
    endpoint: string;
    authHeader: string;
  },
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  const params = new URLSearchParams({
    dataset_id: options.datasetId,
    include_errors: "true",
    notify: "false",
    endpoint: options.endpoint,
    auth_header: options.authHeader,
  });

  const response = await fetchImpl(`${BASE_URL}/trigger?${params}`, {
    method: "POST",
    headers: { ...headers(options.apiKey), "Content-Type": "application/json" },
    body: JSON.stringify(options.inputs),
  });
  if (!response.ok) throw await failure("trigger", response);

  const parsed = triggerResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error("Bright Data trigger returned no snapshot_id");
  return parsed.data.snapshot_id;
}

const progressResponse = z.object({
  status: z.string(),
  records: z.number().optional(),
  errors: z.number().optional(),
});

export type SnapshotProgress = z.infer<typeof progressResponse>;

/** Where a snapshot is: "running", "ready", "failed" and so on. Used as a backstop when a webhook is lost. */
export async function getProgress(
  apiKey: string,
  snapshotId: string,
  fetchImpl: FetchLike = fetch,
): Promise<SnapshotProgress> {
  const response = await fetchImpl(`${BASE_URL}/progress/${encodeURIComponent(snapshotId)}`, {
    headers: headers(apiKey),
  });
  if (!response.ok) throw await failure("progress", response);

  const parsed = progressResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error("Bright Data progress returned an unexpected body");
  return parsed.data;
}

function concat(parts: Uint8Array[], length: number): Uint8Array {
  if (parts.length === 1) return parts[0];
  const joined = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

/**
 * Streams a finished snapshot one record at a time (NDJSON, Bright Data's default format).
 * A single record is 1 to 3 MB and a snapshot of 8 prompts about 25 MB, so it is never loaded whole.
 *
 * It works on bytes and looks for the newline only inside each NEW chunk, decoding a line once, when it is
 * complete. (An earlier version appended to a string and re-scanned all of it for every chunk; with
 * megabyte-long lines that is quadratic and used up the Worker's CPU limit on a real snapshot.)
 * Lines that aren't valid JSON are skipped.
 */
export async function* downloadSnapshot(
  apiKey: string,
  snapshotId: string,
  fetchImpl: FetchLike = fetch,
): AsyncGenerator<unknown> {
  const response = await fetchImpl(
    `${BASE_URL}/snapshot/${encodeURIComponent(snapshotId)}?format=ndjson`,
    { headers: headers(apiKey) },
  );
  if (!response.ok) throw await failure("download", response);
  if (!response.body) return;

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let parts: Uint8Array[] = [];
  let length = 0;

  const parse = (bytes: Uint8Array): { value: unknown } | null => {
    const text = decoder.decode(bytes).trim();
    if (!text) return null;
    try {
      return { value: JSON.parse(text) };
    } catch {
      return null;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    let start = 0;
    let newline = value.indexOf(10, start); // 10 is "\n"
    while (newline !== -1) {
      parts.push(value.subarray(start, newline));
      length += newline - start;
      const parsed = parse(concat(parts, length));
      parts = [];
      length = 0;
      if (parsed) yield parsed.value;

      start = newline + 1;
      newline = value.indexOf(10, start);
    }

    // The rest of this chunk belongs to a line that continues in the next one. Copy it: the chunk may be reused.
    if (start < value.length) {
      parts.push(value.slice(start));
      length += value.length - start;
    }
  }

  if (length > 0) {
    const parsed = parse(concat(parts, length));
    if (parsed) yield parsed.value;
  }
}
