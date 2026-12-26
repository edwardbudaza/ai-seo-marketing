import type { DomainKind } from "@/lib/keyword/schema";

// Sites whose role is well known. Anything not listed is judged from the answers themselves (see analyze.ts).
const KNOWN_KINDS: Record<string, DomainKind> = {
  // community and user-generated
  "reddit.com": "community",
  "quora.com": "community",
  "medium.com": "community",
  "stackoverflow.com": "community",
  "stackexchange.com": "community",
  "news.ycombinator.com": "community",
  "youtube.com": "community",
  "facebook.com": "community",
  "linkedin.com": "community",
  "x.com": "community",
  "twitter.com": "community",
  "substack.com": "community",
  // reference
  "wikipedia.org": "reference",
  "investopedia.com": "reference",
  "britannica.com": "reference",
  "wikihow.com": "reference",
  // reviews and marketplaces
  "g2.com": "commerce",
  "capterra.com": "commerce",
  "getapp.com": "commerce",
  "softwareadvice.com": "commerce",
  "trustpilot.com": "commerce",
  "gartner.com": "commerce",
  "amazon.com": "commerce",
  "takealot.com": "commerce",
  "ebay.com": "commerce",
  // editorial and news
  "forbes.com": "editorial",
  "techradar.com": "editorial",
  "pcmag.com": "editorial",
  "cnet.com": "editorial",
  "zdnet.com": "editorial",
  "wired.com": "editorial",
  "businessinsider.com": "editorial",
  "nerdwallet.com": "editorial",
  "mybroadband.co.za": "editorial",
  "businesstech.co.za": "editorial",
  "moneyweb.co.za": "editorial",
};

const REFERENCE_SUFFIXES = [".edu", ".gov", ".ac.za", ".gov.za", ".ac.uk", ".gov.uk"];

/** The kind of a host from what we know about it, or null when it needs to be judged from the answers. */
export function knownKind(host: string): DomainKind | null {
  for (const [domain, kind] of Object.entries(KNOWN_KINDS)) {
    if (host === domain || host.endsWith(`.${domain}`)) return kind;
  }
  if (REFERENCE_SUFFIXES.some((suffix) => host.endsWith(suffix))) return "reference";
  return null;
}

// Parts of a hostname that aren't a brand name.
const NOT_BRAND_LABELS = new Set(["www", "com", "co", "org", "net", "io", "app", "dev", "ai", "info", "biz", "shop", "online", "blog", "help", "support", "docs", "za", "uk", "us", "au", "ca", "in", "de", "fr"]);

/** Possible brand names in a hostname: "quickbooks.intuit.com" gives ["quickbooks", "intuit"]. */
export function brandCandidates(host: string): string[] {
  return host
    .split(".")
    .filter((label) => label.length >= 4 && !NOT_BRAND_LABELS.has(label));
}
