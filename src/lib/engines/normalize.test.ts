import { describe, expect, it } from "vitest";

import { aggregateHosts, cleanUrl, normalizeAiMode, normalizeChatGpt } from "./normalize";

describe("cleanUrl", () => {
  it("strips tracking parameters and fragments but keeps meaningful ones", () => {
    expect(cleanUrl("https://www.sage.com/en-za/?utm_source=chatgpt.com")).toEqual({
      url: "https://www.sage.com/en-za/",
      host: "sage.com",
    });
    expect(cleanUrl("https://example.com/a?id=7&gclid=abc&utm_medium=x#:~:text=hello")).toEqual({
      url: "https://example.com/a?id=7",
      host: "example.com",
    });
  });

  it("drops the bare trailing slash on a root URL", () => {
    expect(cleanUrl("https://odea.co.za/")?.url).toBe("https://odea.co.za");
  });

  it("rejects non-http(s) and malformed input", () => {
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("mailto:a@b.co")).toBeNull();
    expect(cleanUrl("not a url")).toBeNull();
    expect(cleanUrl("")).toBeNull();
  });
});

const chatGptRecord = {
  prompt: "What is the best accounting software in South Africa?",
  index: 1,
  answer_text_markdown: "Xero and Sage are popular choices.",
  citations: [
    { url: "https://www.sage.com/en-za/?utm_source=chatgpt.com", title: "Sage South Africa", cited: true, position: 1 },
    { url: "https://www.xero.com/za/?utm_source=chatgpt.com", title: "Xero", cited: true, position: 2 },
    { url: "https://www.sage.com/en-za/products/sage-accounting/?utm_source=chatgpt.com", title: "Sage Accounting", cited: true, position: 3 },
  ],
  search_sources: [
    { url: "https://www.xero.com/za/", title: "Xero", rank: 2 },
    { url: "https://www.fundibiz.co.za/accounting", title: "Fundibiz", rank: 4 },
  ],
  // huge fields the real records carry; parsing must drop them
  answer_html: "<div>".repeat(1000),
  response_raw: "{}".repeat(1000),
};

describe("normalizeChatGpt", () => {
  const answer = normalizeChatGpt(chatGptRecord)!;

  it("maps the prompt, index and answer", () => {
    expect(answer.engine).toBe("chatgpt");
    expect(answer.promptIndex).toBe(1);
    expect(answer.text).toBe("Xero and Sage are popular choices.");
  });

  it("cleans URLs, dedupes pages, and marks consulted-only sources as not cited", () => {
    expect(answer.citations.map((c) => [c.host, c.cited])).toEqual([
      ["sage.com", true],
      ["xero.com", true],
      ["sage.com", true], // a different page on the same host stays a separate mention
      ["fundibiz.co.za", false],
    ]);
    expect(answer.citations.some((c) => c.url.includes("utm_"))).toBe(false);
  });

  it("does not carry the huge raw fields", () => {
    expect(JSON.stringify(answer).length).toBeLessThan(2000);
  });

  it("returns null for an unusable record", () => {
    expect(normalizeChatGpt({ error: "dead page" })).toBeNull();
    expect(normalizeChatGpt(null)).toBeNull();
  });

  it("tolerates missing or null arrays", () => {
    const sparse = normalizeChatGpt({ prompt: "p", index: 2, citations: null });
    expect(sparse).toMatchObject({ promptIndex: 2, citations: [] });
  });
});

describe("normalizeAiMode", () => {
  const record = {
    prompt: "What is the best accounting software in South Africa?",
    index: 1,
    answer_text_markdown: "Odea compares the main options.",
    citations: [
      { url: "https://odea.co.za/", title: "Xero vs SAGE vs Quickbooks South Africa", domain: "https://odea.co.za", cited: true },
      { url: "https://www.xero.com/za/", title: "Xero", domain: "https://xero.com", cited: true },
    ],
    links_attached: [
      { url: "https://odea.co.za/", text: "odea.co.za", position: 1 },
      { url: "https://www.xero.com/za/pricing/#:~:text=plans", text: "xero.com", position: 2 },
    ],
    citations_mapping: [{ indices: [0] }],
    answer_html: "<div>".repeat(1000),
  };
  const answer = normalizeAiMode(record)!;

  it("keeps cited sources, adds linked-only ones, and dedupes", () => {
    expect(answer.citations.map((c) => [c.host, c.cited])).toEqual([
      ["odea.co.za", true],
      ["xero.com", true],
      ["xero.com", false], // the pricing page was linked but not cited
    ]);
  });

  it("reports the engine", () => {
    expect(answer.engine).toBe("google_aimode");
  });
});

describe("aggregateHosts", () => {
  it("counts mentions per host across engines and prompts", () => {
    const a = normalizeChatGpt(chatGptRecord)!;
    const b = normalizeAiMode({
      prompt: "p",
      index: 2,
      citations: [{ url: "https://www.xero.com/za/", cited: true }],
    })!;

    const stats = aggregateHosts([a, b]);
    const sage = stats.find((s) => s.host === "sage.com")!;
    const xero = stats.find((s) => s.host === "xero.com")!;

    expect(sage).toEqual({ host: "sage.com", mentions: 2, citedMentions: 2, engines: ["chatgpt"], prompts: 1 });
    expect(xero.engines).toEqual(["chatgpt", "google_aimode"]);
    expect(xero.prompts).toBe(2);
    expect(stats[0].mentions).toBeGreaterThanOrEqual(stats[1].mentions);
  });

  it("returns an empty list for no answers", () => {
    expect(aggregateHosts([])).toEqual([]);
  });
});
