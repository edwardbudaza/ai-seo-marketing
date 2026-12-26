import { describe, expect, it } from "vitest";

import { aggregateHosts } from "@/lib/engines/normalize";
import { buildPrompts } from "@/lib/engines/prompts";
import type { NormalizedAnswer, NormalizedCitation } from "@/lib/engines/types";
import { keywordReportV2Schema, type Coverage, type KeywordInput } from "@/lib/keyword/schema";

import { analyzeAnswers, detectBrands, localShare, opportunityScore } from "./analyze";
import { knownKind } from "./kinds";

const cite = (url: string, cited = true): NormalizedCitation => ({
  url,
  host: new URL(url).hostname.replace(/^www\./, ""),
  title: null,
  position: null,
  cited,
});

function answer(
  engine: NormalizedAnswer["engine"],
  promptIndex: number,
  urls: string[],
  text = "",
): NormalizedAnswer {
  return { engine, promptIndex, prompt: `prompt ${promptIndex}`, text, citations: urls.map((u) => cite(u)) };
}

const input: KeywordInput = { keyword: "accounting software", language: "en", country: "ZA" };
const coverage: Coverage[] = [
  { engine: "chatgpt", label: "ChatGPT Search", status: "ok", prompts: 3, citations: 9 },
  { engine: "google_aimode", label: "Google AI Mode", status: "ok", prompts: 3, citations: 6 },
];

describe("knownKind", () => {
  it("knows well-known sites, subdomains and public-sector domains", () => {
    expect(knownKind("reddit.com")).toBe("community");
    expect(knownKind("en.wikipedia.org")).toBe("reference");
    expect(knownKind("g2.com")).toBe("commerce");
    expect(knownKind("mybroadband.co.za")).toBe("editorial");
    expect(knownKind("treasury.gov.za")).toBe("reference");
    expect(knownKind("xero.com")).toBeNull();
  });
});

describe("detectBrands", () => {
  const hosts = ["xero.com", "quickbooks.intuit.com", "odea.co.za", "reddit.com", "unknownblog.example"];

  it("finds a vendor when the answer names it and cites its site", () => {
    const text = "Xero and QuickBooks are popular. See xero.com for pricing.";
    const brands = detectBrands(hosts, [answer("chatgpt", 1, [], text)]);
    expect(brands.get("xero.com")).toBe("Xero");
    expect(brands.get("quickbooks.intuit.com")).toBe("QuickBooks");
  });

  it("ignores a host that is only written out as a link, and hosts of a known kind", () => {
    const brands = detectBrands(hosts, [answer("chatgpt", 1, [], "Compare at odea.co.za and reddit.com threads.")]);
    expect(brands.has("odea.co.za")).toBe(false);
    expect(brands.has("reddit.com")).toBe(false);
    expect(brands.has("unknownblog.example")).toBe(false);
  });
});

describe("localShare", () => {
  const hosts = aggregateHosts([
    answer("chatgpt", 1, ["https://a.co.za/x", "https://b.co.za/y", "https://c.com/z", "https://d.com/w"]),
  ]);

  it("measures the share from the country's own domain", () => {
    expect(localShare(hosts, "ZA")).toBe(0.5);
  });

  it("returns null where the signal would mislead (US) or there is nothing to measure", () => {
    expect(localShare(hosts, "US")).toBeNull();
    expect(localShare([], "ZA")).toBeNull();
  });

  it("uses uk for Great Britain", () => {
    const uk = aggregateHosts([answer("chatgpt", 1, ["https://a.co.uk/x", "https://b.com/y"])]);
    expect(localShare(uk, "GB")).toBe(0.5);
  });
});

describe("opportunityScore", () => {
  const base = { concentration: 0.5, diversity: 0.5, localShare: 0.1 };

  it("stays between 0 and 100", () => {
    expect(opportunityScore({ concentration: 1, diversity: 0, localShare: 1 })).toBeGreaterThanOrEqual(0);
    expect(opportunityScore({ concentration: 0, diversity: 1, localShare: 0 })).toBeLessThanOrEqual(100);
  });

  it("falls as citations concentrate in a few sites, and rises with diversity and a local gap", () => {
    expect(opportunityScore({ ...base, concentration: 0.8 })).toBeLessThan(opportunityScore({ ...base, concentration: 0.2 }));
    expect(opportunityScore({ ...base, diversity: 0.9 })).toBeGreaterThan(opportunityScore({ ...base, diversity: 0.2 }));
    expect(opportunityScore({ ...base, localShare: 0.0 })).toBeGreaterThan(opportunityScore({ ...base, localShare: 0.5 }));
  });
});

describe("analyzeAnswers", () => {
  const prompts = buildPrompts(input, 3);
  const answers = [
    answer("chatgpt", 1, ["https://www.reddit.com/r/a", "https://www.reddit.com/r/b", "https://www.xero.com/za/", "https://g2.com/x"], "Xero is popular."),
    answer("chatgpt", 2, ["https://www.reddit.com/r/c", "https://www.sage.com/za/", "https://forbes.com/a"], "Sage is another."),
    answer("chatgpt", 3, ["https://quora.com/q", "https://xero.com/za/pricing"], ""),
    answer("google_aimode", 1, ["https://www.xero.com/za/", "https://reddit.com/r/d"], ""),
    answer("google_aimode", 2, ["https://example.co.za/guide"], ""),
  ];
  const report = analyzeAnswers({ answers, prompts, input, coverage });

  it("produces a report the UI's schema accepts", () => {
    expect(() => keywordReportV2Schema.parse(report)).not.toThrow();
  });

  it("ranks domains by mentions, with shares that never exceed 100%", () => {
    expect(report.domains[0].domain).toBe("reddit.com");
    const mentions = report.domains.map((d) => d.mentions);
    expect(mentions).toEqual([...mentions].sort((a, b) => b - a));
    expect(report.domains.reduce((sum, d) => sum + d.share, 0)).toBeLessThanOrEqual(1.001);
  });

  it("classifies kinds and finds vendors named in the answers", () => {
    expect(report.domains.find((d) => d.domain === "reddit.com")?.kind).toBe("community");
    expect(report.competitors.map((c) => c.name)).toEqual(expect.arrayContaining(["Xero", "Sage"]));
  });

  it("derives opportunities from the data, strongest first, at most four", () => {
    expect(report.opportunities.length).toBeGreaterThanOrEqual(1);
    expect(report.opportunities.length).toBeLessThanOrEqual(4);
    const order = { high: 0, medium: 1, low: 2 } as const;
    const impacts = report.opportunities.map((o) => order[o.impact]);
    expect(impacts).toEqual([...impacts].sort((a, b) => a - b));
    expect(report.opportunities.some((o) => o.title.includes("communities"))).toBe(true);
  });

  it("builds prompts and topics only for questions that returned sources, with relevance up to 100", () => {
    expect(report.prompts).toHaveLength(3);
    expect(Math.max(...report.topics.map((t) => t.relevance))).toBe(100);
    expect(report.topics.every((t) => !t.keyword.endsWith("?"))).toBe(true);
  });

  it("is deterministic and keeps the coverage it was given", () => {
    expect(analyzeAnswers({ answers, prompts, input, coverage })).toEqual(report);
    expect(report.coverage).toEqual(coverage);
  });

  it("names only the engines that returned results in the summary", () => {
    const partial: Coverage[] = [
      { engine: "chatgpt", label: "ChatGPT Search", status: "ok", prompts: 3, citations: 9 },
      { engine: "google_aimode", label: "Google AI Mode", status: "timed_out", prompts: 0, citations: 0 },
    ];
    const result = analyzeAnswers({ answers, prompts, input, coverage: partial });
    expect(result.summary).toContain("ChatGPT Search");
    expect(result.summary).not.toContain("Google AI Mode");
  });

  it("throws when there is nothing cited, so the workflow can fail the report", () => {
    expect(() => analyzeAnswers({ answers: [answer("chatgpt", 1, [])], prompts, input, coverage })).toThrow("no cited sources");
  });
});
