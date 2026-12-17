import { z } from "zod";

import type { EngineId } from "./ids";
import type { NormalizedAnswer, NormalizedCitation } from "./types";

// ---- URL cleaning ----

const TRACKING_PREFIXES = ["utm_", "mc_", "oly_", "vero_", "_hs"];
const TRACKING_PARAMS = new Set(["gclid", "dclid", "fbclid", "msclkid", "yclid", "igshid", "ref_src"]);

function isTrackingParam(name: string) {
  const lower = name.toLowerCase();
  return TRACKING_PARAMS.has(lower) || TRACKING_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

/** Strips tracking parameters and fragments, and returns the hostname for grouping. Null for anything that isn't an http(s) URL. */
export function cleanUrl(input: string): { url: string; host: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(input.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;

  parsed.hash = "";
  for (const key of [...parsed.searchParams.keys()]) {
    if (isTrackingParam(key)) parsed.searchParams.delete(key);
  }

  const host = parsed.hostname.replace(/^www\./, "");
  let url = parsed.toString();
  if (parsed.pathname === "/" && !parsed.search && url.endsWith("/")) url = url.slice(0, -1);
  return { url, host };
}

/** Same page, regardless of "www." or a trailing slash. */
function dedupeKey(url: string) {
  const parsed = new URL(url);
  const path = parsed.pathname.replace(/\/$/, "");
  return `${parsed.hostname.replace(/^www\./, "")}${path}${parsed.search}`;
}

type RawLink = { url: string; title?: string | null; position?: number | null; cited: boolean };

function toCitations(links: RawLink[]): NormalizedCitation[] {
  const seen = new Map<string, NormalizedCitation>();
  for (const link of links) {
    const cleaned = cleanUrl(link.url);
    if (!cleaned) continue;

    const key = dedupeKey(cleaned.url);
    const existing = seen.get(key);
    if (existing) {
      existing.cited = existing.cited || link.cited;
      existing.title ??= link.title?.trim() || null;
      continue;
    }
    seen.set(key, {
      url: cleaned.url,
      host: cleaned.host,
      title: link.title?.trim() || null,
      position: link.position ?? null,
      cited: link.cited,
    });
  }
  return [...seen.values()];
}

// ---- Raw record shapes (only the fields we read; everything else, including the huge HTML fields, is dropped by parsing) ----

/** An array field that may be missing or null. */
const list = <T extends z.ZodType>(item: T) =>
  z
    .array(item)
    .nullish()
    .transform((value) => value ?? []);

const chatGptRecord = z.object({
  prompt: z.string(),
  index: z.number().int().nullish(),
  answer_text_markdown: z.string().nullish(),
  answer_text: z.string().nullish(),
  citations: list(
    z.object({
      url: z.string(),
      title: z.string().nullish(),
      cited: z.boolean().nullish(),
      position: z.number().nullish(),
    }),
  ),
  search_sources: list(
    z.object({ url: z.string(), title: z.string().nullish(), rank: z.number().nullish() }),
  ),
});

const aiModeRecord = z.object({
  prompt: z.string(),
  index: z.number().int().nullish(),
  answer_text_markdown: z.string().nullish(),
  answer_text: z.string().nullish(),
  citations: list(
    z.object({ url: z.string(), title: z.string().nullish(), cited: z.boolean().nullish() }),
  ),
  links_attached: list(
    z.object({ url: z.string(), text: z.string().nullish(), position: z.number().nullish() }),
  ),
});

// ---- Per-engine normalisers ----

export function normalizeChatGpt(record: unknown): NormalizedAnswer | null {
  const parsed = chatGptRecord.safeParse(record);
  if (!parsed.success) return null;
  const raw = parsed.data;

  return {
    engine: "chatgpt" satisfies EngineId,
    promptIndex: raw.index ?? 0,
    prompt: raw.prompt,
    text: raw.answer_text_markdown ?? raw.answer_text ?? "",
    citations: toCitations([
      ...raw.citations.map((item) => ({
        url: item.url,
        title: item.title,
        position: item.position,
        cited: item.cited ?? true,
      })),
      // Sources the engine consulted but did not cite
      ...raw.search_sources.map((item) => ({
        url: item.url,
        title: item.title,
        position: item.rank,
        cited: false,
      })),
    ]),
  };
}

export function normalizeAiMode(record: unknown): NormalizedAnswer | null {
  const parsed = aiModeRecord.safeParse(record);
  if (!parsed.success) return null;
  const raw = parsed.data;

  return {
    engine: "google_aimode" satisfies EngineId,
    promptIndex: raw.index ?? 0,
    prompt: raw.prompt,
    text: raw.answer_text_markdown ?? raw.answer_text ?? "",
    citations: toCitations([
      ...raw.citations.map((item) => ({
        url: item.url,
        title: item.title,
        cited: item.cited ?? true,
      })),
      // Links shown in the answer that aren't in the citation list
      ...raw.links_attached.map((item) => ({
        url: item.url,
        title: item.text,
        position: item.position,
        cited: false,
      })),
    ]),
  };
}

// ---- Aggregation across engines and prompts ----

export type HostStat = {
  host: string;
  /** Distinct URLs from this host, summed over every answer. */
  mentions: number;
  /** The subset of mentions the engine actually cited. */
  citedMentions: number;
  engines: EngineId[];
  /** Number of distinct prompts whose answers included this host. */
  prompts: number;
};

export function aggregateHosts(answers: NormalizedAnswer[]): HostStat[] {
  const stats = new Map<
    string,
    { mentions: number; cited: number; engines: Set<EngineId>; prompts: Set<number> }
  >();

  for (const answer of answers) {
    for (const citation of answer.citations) {
      const entry = stats.get(citation.host) ?? {
        mentions: 0,
        cited: 0,
        engines: new Set<EngineId>(),
        prompts: new Set<number>(),
      };
      entry.mentions += 1;
      if (citation.cited) entry.cited += 1;
      entry.engines.add(answer.engine);
      entry.prompts.add(answer.promptIndex);
      stats.set(citation.host, entry);
    }
  }

  return [...stats.entries()]
    .map(([host, entry]) => ({
      host,
      mentions: entry.mentions,
      citedMentions: entry.cited,
      engines: [...entry.engines].sort(),
      prompts: entry.prompts.size,
    }))
    .sort((a, b) => b.mentions - a.mentions || a.host.localeCompare(b.host));
}
