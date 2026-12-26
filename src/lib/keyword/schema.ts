import { z } from "zod";

import { MARKET_CODES } from "@/lib/countries";
import { isSupportedMarket } from "@/lib/engines/markets";

export const LANGUAGES = {
  en: "English",
  af: "Afrikaans",
  es: "Spanish",
  fr: "French",
  de: "German",
  pt: "Portuguese",
  it: "Italian",
  nl: "Dutch",
} as const;

export type LanguageCode = keyof typeof LANGUAGES;
const LANGUAGE_CODES = Object.keys(LANGUAGES) as [LanguageCode, ...LanguageCode[]];

// ---- Input: what the user asks for ----

export const keywordInputSchema = z.object({
  keyword: z
    .string()
    .trim()
    .min(2, "Enter at least 2 characters.")
    .max(120, "Keep it under 120 characters."),
  language: z.enum(LANGUAGE_CODES, { error: "Pick a language." }),
  country: z.preprocess(
    (value) => (typeof value === "string" ? value.toUpperCase() : value),
    z
      .enum(MARKET_CODES, { error: "Pick a country from the list." })
      .refine((code) => isSupportedMarket(code), "That country isn't supported yet."),
  ),
});

export type KeywordInput = z.infer<typeof keywordInputSchema>;

// ---- Result: what the job produces (stored as JSON, resultVersion = 1) ----

export const DOMAIN_KINDS = [
  "editorial",
  "community",
  "commerce",
  "reference",
  "brand",
  "other",
] as const;
export type DomainKind = (typeof DOMAIN_KINDS)[number];

export const IMPACT_LEVELS = ["high", "medium", "low"] as const;
export type Impact = (typeof IMPACT_LEVELS)[number];

export const keywordReportSchema = z.object({
  score: z.number().int().min(0).max(100),
  summary: z.string(),
  stats: z.object({
    sources: z.number().int().nonnegative(),
    domains: z.number().int().nonnegative(),
    competitors: z.number().int().nonnegative(),
    prompts: z.number().int().nonnegative(),
  }),
  domains: z.array(
    z.object({
      domain: z.string(),
      kind: z.enum(DOMAIN_KINDS),
      mentions: z.number().int().nonnegative(),
      share: z.number().min(0).max(1),
    }),
  ),
  competitors: z.array(
    z.object({
      name: z.string(),
      domain: z.string(),
      mentions: z.number().int().nonnegative(),
      share: z.number().min(0).max(1),
    }),
  ),
  opportunities: z.array(
    z.object({ title: z.string(), detail: z.string(), impact: z.enum(IMPACT_LEVELS) }),
  ),
  prompts: z.array(
    z.object({ text: z.string(), why: z.string(), impact: z.enum(IMPACT_LEVELS) }),
  ),
  topics: z.array(
    z.object({
      keyword: z.string(),
      cluster: z.string(),
      relevance: z.number().int().min(0).max(100),
    }),
  ),
});

export type KeywordReport = z.infer<typeof keywordReportSchema>;

// Version 2 adds which engines contributed, so a partial report says so.
export const ENGINE_STATUSES = ["ok", "timed_out", "failed"] as const;

export const coverageSchema = z.object({
  engine: z.string(),
  label: z.string(),
  status: z.enum(ENGINE_STATUSES),
  prompts: z.number().int().nonnegative(),
  citations: z.number().int().nonnegative(),
});

export type Coverage = z.infer<typeof coverageSchema>;

export const keywordReportV2Schema = keywordReportSchema.extend({
  coverage: z.array(coverageSchema),
});

export type KeywordReportV2 = z.infer<typeof keywordReportV2Schema>;

/** What the UI renders: every version, with coverage present from version 2. */
export type ParsedKeywordReport = KeywordReport & { coverage?: Coverage[] };

/** Reads a stored result. Returns null for unknown versions or malformed data. */
export function parseKeywordReport(version: number, raw: unknown): ParsedKeywordReport | null {
  if (version === 1) {
    const parsed = keywordReportSchema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (version === 2) {
    const parsed = keywordReportV2Schema.safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  return null;
}

// ---- Derived values: computed when displayed, never stored ----

export function scoreBand(score: number) {
  if (score < 40) return "Limited opportunity";
  if (score < 65) return "Promising opportunity";
  if (score < 85) return "Strong opportunity";
  return "Excellent opportunity";
}

export const KIND_LABELS: Record<DomainKind, string> = {
  editorial: "Editorial",
  community: "Community",
  commerce: "Reviews & commerce",
  reference: "Reference",
  brand: "Brand",
  other: "Other",
};

export function summarizeKinds(domains: KeywordReport["domains"]) {
  const total = domains.reduce((sum, item) => sum + item.mentions, 0) || 1;
  const byKind = new Map<DomainKind, number>();
  for (const item of domains) {
    byKind.set(item.kind, (byKind.get(item.kind) ?? 0) + item.mentions);
  }
  return [...byKind.entries()]
    .map(([kind, mentions]) => ({ kind, mentions, share: mentions / total }))
    .sort((a, b) => b.mentions - a.mentions);
}
