import { countryName } from "@/lib/countries";

import type { KeywordInput, KeywordReport } from "./schema";

// Deterministic pseudo-random numbers, so the same keyword gives the same demo report.
function hash(text: string) {
  let value = 2166136261;
  for (const char of text) {
    value ^= char.codePointAt(0)!;
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DOMAIN_POOL = [
  { domain: "reddit.com", kind: "community" },
  { domain: "quora.com", kind: "community" },
  { domain: "medium.com", kind: "community" },
  { domain: "forbes.com", kind: "editorial" },
  { domain: "techradar.com", kind: "editorial" },
  { domain: "nerdwallet.com", kind: "editorial" },
  { domain: "g2.com", kind: "commerce" },
  { domain: "trustpilot.com", kind: "commerce" },
  { domain: "capterra.com", kind: "commerce" },
  { domain: "wikipedia.org", kind: "reference" },
  { domain: "investopedia.com", kind: "reference" },
  { domain: "hubspot.com", kind: "brand" },
  { domain: "zapier.com", kind: "brand" },
] as const;

const COMPETITOR_NAMES = [
  "Northwind Labs", "Brightloop", "Kestrel", "Pinecrest", "Orbit Desk", "Tidewater", "Quill",
];

export function buildDemoKeywordReport(input: KeywordInput): KeywordReport {
  const random = seeded(hash(`${input.keyword.toLowerCase()}|${input.country}|${input.language}`));
  const keyword = input.keyword;
  const country = countryName(input.country);

  function shuffle<T>(items: readonly T[]) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // Domains: 8 of the pool, most-cited first
  const picked = shuffle(DOMAIN_POOL).slice(0, 8);
  const mentionCounts = picked.map(() => 8 + Math.floor(random() * 40)).sort((a, b) => b - a);
  const sources = mentionCounts.reduce((sum, n) => sum + n, 0) + 30 + Math.floor(random() * 80);
  const domains = picked.map((item, index) => ({
    domain: item.domain,
    kind: item.kind,
    mentions: mentionCounts[index],
    share: Number((mentionCounts[index] / sources).toFixed(3)),
  }));

  // Competitors: reserved .example domains, so nothing here points at a real company
  const competitors = shuffle(COMPETITOR_NAMES)
    .slice(0, 5)
    .map((name) => {
      const mentions = 4 + Math.floor(random() * 24);
      return {
        name,
        domain: `${name.toLowerCase().replace(/[^a-z]+/g, "")}.example`,
        mentions,
        share: Number((mentions / sources).toFixed(3)),
      };
    })
    .sort((a, b) => b.mentions - a.mentions);

  const impacts = ["high", "medium", "low"] as const;

  const opportunities = [
    {
      title: `Publish a comparison page for "${keyword}"`,
      detail: "AI answers keep citing list-style comparisons. A page that compares options on price, fit and limits has a clear gap to fill.",
    },
    {
      title: `Answer the setup questions around "${keyword}"`,
      detail: "Community threads dominate the how-do-I questions. A clear step-by-step guide can displace them.",
    },
    {
      title: `Add real numbers to your "${keyword}" pages`,
      detail: "Cited pages tend to include specific figures, dates and named examples. Thin overviews are rarely quoted.",
    },
    {
      title: `Cover ${country} specifics`,
      detail: "Few sources address local pricing, rules or availability, which leaves room for a locally focused page.",
    },
  ].map((item, index) => ({ ...item, impact: impacts[Math.min(index, 2)] }));

  const promptTemplates = [
    ["What is the best", "Broad recommendation question that AI answers with short lists."],
    ["How much does", "Pricing questions are answered from a handful of review sites."],
    ["How do I choose", "Decision-help questions reward pages with clear criteria."],
    ["Is it worth it to use", "Skeptical questions pull from community discussion."],
    ["Common problems with", "Troubleshooting questions lean on forums and support pages."],
    ["Alternatives to", "Switching questions favor comparison and review sources."],
  ];
  const prompts = shuffle(promptTemplates).map(([lead, why], index) => ({
    text: `${lead} ${keyword}${lead.endsWith("use") ? "?" : lead.startsWith("What") ? "?" : ""}`.trim(),
    why,
    impact: impacts[index % 3],
  }));

  const topicClusters: Record<string, string[]> = {
    "Getting started": [`${keyword} for beginners`, `how to set up ${keyword}`],
    Comparison: [`best ${keyword}`, `${keyword} alternatives`, `${keyword} vs competitors`],
    Pricing: [`${keyword} pricing`, `free ${keyword}`],
    Troubleshooting: [`${keyword} not working`, `${keyword} problems`],
  };
  const topics = Object.entries(topicClusters).flatMap(([cluster, items]) =>
    items.map((item) => ({
      keyword: item,
      cluster,
      relevance: 40 + Math.floor(random() * 59),
    })),
  );

  const score = 38 + Math.floor(random() * 52);

  return {
    score,
    summary: `AI answers about "${keyword}" in ${country} lean on ${domains[0].domain} and ${domains.length - 1} other frequently cited domains. Community and review sources carry most of the weight, which leaves room for a well-structured guide and a comparison page.`,
    stats: {
      sources,
      domains: domains.length + 12 + Math.floor(random() * 25),
      competitors: competitors.length,
      prompts: prompts.length,
    },
    domains,
    competitors,
    opportunities,
    prompts,
    topics,
  };
}
