import { countryName } from "@/lib/countries";
import { aggregateHosts, type HostStat } from "@/lib/engines/normalize";
import type { NormalizedAnswer } from "@/lib/engines/types";
import type { PromptIntent, ResearchPrompt } from "@/lib/engines/prompts";
import {
  KIND_LABELS,
  type Coverage,
  type DomainKind,
  type Impact,
  type KeywordReportV2,
} from "@/lib/keyword/schema";
import type { KeywordInput } from "@/lib/keyword/schema";

import { brandCandidates, knownKind } from "./kinds";

const percent = (share: number) => `${Math.round(share * 100)}%`;
const round3 = (value: number) => Number(value.toFixed(3));
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// ---- Brand detection ----

/**
 * A host is a vendor (a "brand") when an engine names it in its answer text and also cites its site:
 * the answer says "Xero" and cites xero.com. Returns the brand's name as written in the answers.
 */
export function detectBrands(hosts: string[], answers: NormalizedAnswer[]): Map<string, string> {
  const text = answers.map((answer) => answer.text).join("\n");
  const brands = new Map<string, string>();

  for (const host of hosts) {
    if (knownKind(host)) continue;
    for (const candidate of brandCandidates(host)) {
      // The "(?!\\.[a-z])" skips the host written out as a link ("xero.com"), which is attribution, not a mention.
      const match = new RegExp(`\\b${candidate}\\b(?!\\.[a-z])`, "i").exec(text);
      if (match) {
        brands.set(host, match[0]);
        break;
      }
    }
  }
  return brands;
}

// ---- Local sources ----

const COUNTRY_TLD: Record<string, string> = { GB: "uk" };
// .us is rarely used for US sites, so the local-gap signal would only mislead there.
const NO_LOCAL_SIGNAL = new Set(["US"]);

/** Share of mentions from sites on the country's own domain (for South Africa: .za). Null when it isn't a useful signal. */
export function localShare(hosts: HostStat[], country: string): number | null {
  if (NO_LOCAL_SIGNAL.has(country)) return null;
  const tld = COUNTRY_TLD[country] ?? country.toLowerCase();
  const total = hosts.reduce((sum, host) => sum + host.mentions, 0);
  if (total === 0) return null;
  const local = hosts
    .filter((host) => host.host.endsWith(`.${tld}`))
    .reduce((sum, host) => sum + host.mentions, 0);
  return local / total;
}

// ---- The score ----

/**
 * "How easy is it to win a citation for this keyword", 0 to 100, higher is easier.
 *  - concentration: how much of all citations the top 3 sites hold (more concentrated = harder to displace)
 *  - diversity: distinct sites per citation (more fragmented = more room for a new source)
 *  - local gap: how few citations come from the country's own sites (a gap a local page can fill)
 */
export function opportunityScore(args: { concentration: number; diversity: number; localShare: number | null }) {
  const localGap = args.localShare === null ? 0.5 : 1 - Math.min(1, args.localShare * 3);
  const raw = 30 + 30 * (1 - args.concentration) + 20 * args.diversity + 20 * localGap;
  return Math.round(clamp(raw, 0, 100));
}

// ---- Prompts and topics ----

const WHY: Record<PromptIntent, string> = {
  recommendation: "Broad recommendation question that AI answers with short lists.",
  comparison: "Comparison questions are answered from review and vendor pages.",
  pricing: "Pricing questions are answered from a handful of vendor and review sites.",
  selection: "Decision-help questions reward pages with clear criteria.",
  "pros-cons": "Evaluation questions pull from reviews and discussion.",
  problems: "Troubleshooting questions lean on forums and support pages.",
  beginner: "Beginner questions reward clear, step-by-step guides.",
  expert: "Expert-opinion questions favour authoritative editorial sources.",
};

const CLUSTER: Record<PromptIntent, string> = {
  recommendation: "Comparison",
  comparison: "Comparison",
  pricing: "Pricing",
  selection: "Getting started",
  beginner: "Getting started",
  "pros-cons": "Evaluation",
  expert: "Evaluation",
  problems: "Troubleshooting",
};

function impactForSources(distinctSources: number): Impact {
  // Fewer sources cited for a question means a smaller field to beat.
  if (distinctSources <= 3) return "high";
  if (distinctSources <= 6) return "medium";
  return "low";
}

// ---- The analysis ----

export type AnalysisInput = {
  answers: NormalizedAnswer[];
  prompts: ResearchPrompt[];
  input: KeywordInput;
  coverage: Coverage[];
};

/**
 * Turns the engines' normalised answers into a report. Pure and deterministic: the same answers always give
 * the same report, which is what makes it testable and lets saved evidence be re-analysed later.
 * Throws when there are no citations at all, because there is nothing to report on.
 */
export function analyzeAnswers({ answers, prompts, input, coverage }: AnalysisInput): KeywordReportV2 {
  const hosts = aggregateHosts(answers);
  const totalMentions = hosts.reduce((sum, host) => sum + host.mentions, 0);
  if (totalMentions === 0) throw new Error("The engines returned no cited sources");

  const brands = detectBrands(hosts.map((host) => host.host), answers);
  const kindOf = (host: string): DomainKind =>
    knownKind(host) ?? (brands.has(host) ? "brand" : "other");

  const share = (mentions: number) => round3(mentions / totalMentions);

  const domains = hosts.slice(0, 8).map((host) => ({
    domain: host.host,
    kind: kindOf(host.host),
    mentions: host.mentions,
    share: share(host.mentions),
  }));

  const competitors = hosts
    .filter((host) => brands.has(host.host))
    .slice(0, 5)
    .map((host) => ({
      name: brands.get(host.host)!,
      domain: host.host,
      mentions: host.mentions,
      share: share(host.mentions),
    }));

  // Shares by kind, over all hosts (not just the top 8)
  const kindShare = new Map<DomainKind, number>();
  for (const host of hosts) {
    const kind = kindOf(host.host);
    kindShare.set(kind, (kindShare.get(kind) ?? 0) + host.mentions / totalMentions);
  }
  const shareOf = (kind: DomainKind) => kindShare.get(kind) ?? 0;

  const concentration = hosts.slice(0, 3).reduce((sum, host) => sum + host.mentions, 0) / totalMentions;
  const diversity = hosts.length / totalMentions;
  const local = localShare(hosts, input.country);
  const country = countryName(input.country);

  // Which engines cited which hosts: low overlap means each engine has its own sources.
  const enginesPerHost = hosts.map((host) => host.engines.length);
  const sharedHosts = enginesPerHost.filter((count) => count > 1).length;
  const overlap = hosts.length ? sharedHosts / hosts.length : 0;
  const multipleEngines = new Set(answers.map((answer) => answer.engine)).size > 1;

  // ---- Opportunities: each rule fires only when the data supports it ----
  const candidates: Array<{ title: string; detail: string; impact: Impact }> = [];

  if (local !== null && local < 0.2) {
    candidates.push({
      title: `Publish content specific to ${country}`,
      detail: `Only ${percent(local)} of citations come from ${country}'s own sites, so a locally focused page has room to be cited.`,
      impact: local < 0.1 ? "high" : "medium",
    });
  }
  if (shareOf("community") >= 0.2) {
    candidates.push({
      title: "Answer the questions communities are answering",
      detail: `Community sources make up ${percent(shareOf("community"))} of citations. A clear, well-structured guide can compete with forum threads.`,
      impact: shareOf("community") >= 0.4 ? "high" : "medium",
    });
  }
  if (shareOf("commerce") >= 0.15) {
    candidates.push({
      title: "Be present on the review sites AI cites",
      detail: `Review and marketplace sites hold ${percent(shareOf("commerce"))} of citations. Listings and reviews there feed the answers directly.`,
      impact: shareOf("commerce") >= 0.3 ? "high" : "medium",
    });
  }
  if (shareOf("editorial") >= 0.2) {
    candidates.push({
      title: "Earn coverage in the publications AI cites",
      detail: `Editorial sources account for ${percent(shareOf("editorial"))} of citations. Original data or expert commentary is what gets quoted.`,
      impact: "medium",
    });
  }
  if (shareOf("brand") < 0.2) {
    candidates.push({
      title: `Publish a dedicated page for "${input.keyword}"`,
      detail: `Vendor sites make up only ${percent(shareOf("brand"))} of citations, so there is room for a focused page that answers the question directly.`,
      impact: "high",
    });
  }
  if (concentration < 0.4) {
    candidates.push({
      title: "Sources are fragmented, so no one owns this topic",
      detail: `The top three sites hold only ${percent(concentration)} of citations. A new authoritative page can realistically earn a place.`,
      impact: "high",
    });
  } else if (concentration >= 0.6) {
    candidates.push({
      title: "A few sites dominate the citations",
      detail: `The top three sites hold ${percent(concentration)} of citations. Winning here means offering something they don't.`,
      impact: "low",
    });
  }
  const citedOnce = hosts.filter((host) => host.mentions === 1).length;
  if (hosts.length >= 4 && citedOnce / hosts.length >= 0.5) {
    candidates.push({
      title: "Most sources are cited only once",
      detail: `${citedOnce} of ${hosts.length} sites appear a single time, so there is no fixed set of winners to displace.`,
      impact: "medium",
    });
  }
  if (shareOf("brand") >= 0.5) {
    candidates.push({
      title: "Vendor sites are cited directly",
      detail: `Vendor sites hold ${percent(shareOf("brand"))} of citations. Product and comparison pages that answer buyers' questions get quoted.`,
      impact: "medium",
    });
  }
  if (multipleEngines && overlap < 0.2) {
    candidates.push({
      title: "Each engine cites different sources",
      detail: `Only ${percent(overlap)} of sites are cited by more than one engine, so visibility has to be built for each separately.`,
      impact: "medium",
    });
  }

  const impactOrder: Record<Impact, number> = { high: 0, medium: 1, low: 2 };
  const opportunities = candidates
    .map((item, index) => ({ item, index }))
    .sort((a, b) => impactOrder[a.item.impact] - impactOrder[b.item.impact] || a.index - b.index)
    .slice(0, 4)
    .map(({ item }) => item);

  // ---- Prompts and topics, from what each question actually returned ----
  const perPrompt = new Map<number, { hosts: Set<string>; citations: number }>();
  for (const answer of answers) {
    const entry = perPrompt.get(answer.promptIndex) ?? { hosts: new Set<string>(), citations: 0 };
    for (const citation of answer.citations) {
      entry.hosts.add(citation.host);
      entry.citations += 1;
    }
    perPrompt.set(answer.promptIndex, entry);
  }
  const maxCitations = Math.max(1, ...[...perPrompt.values()].map((entry) => entry.citations));

  const answered = prompts.filter((prompt) => perPrompt.has(prompt.index));
  const promptItems = answered.map((prompt) => ({
    text: prompt.text,
    why: WHY[prompt.intent],
    impact: impactForSources(perPrompt.get(prompt.index)!.hosts.size),
  }));
  const topics = answered.map((prompt) => ({
    keyword: prompt.text.replace(/\s+Answer in [A-Za-z]+\.$/, "").replace(/[?.]+$/, ""),
    cluster: CLUSTER[prompt.intent],
    relevance: Math.round((100 * perPrompt.get(prompt.index)!.citations) / maxCitations),
  }));

  // ---- Score and summary ----
  const score = opportunityScore({ concentration, diversity, localShare: local });

  const leading = domains[0];
  const dominantKind = [...kindShare.entries()].sort((a, b) => b[1] - a[1])[0];
  const engineLabels = coverage.filter((item) => item.status === "ok").map((item) => item.label);
  const summary = [
    `For "${input.keyword}" in ${country}, ${engineLabels.join(" and ") || "the AI engines"} cited ${hosts.length} different sites across ${totalMentions} citations.`,
    `${leading.domain} leads with ${percent(leading.share)}.`,
    dominantKind
      ? `${KIND_LABELS[dominantKind[0]]} sources carry the most weight (${percent(dominantKind[1])}).`
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    score,
    summary,
    stats: {
      sources: totalMentions,
      domains: hosts.length,
      competitors: competitors.length,
      prompts: promptItems.length,
    },
    domains,
    competitors,
    opportunities,
    prompts: promptItems,
    topics,
    coverage,
  };
}
