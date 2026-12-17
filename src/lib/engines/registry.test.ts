import { describe, expect, it } from "vitest";

import { keywordInputSchema } from "@/lib/keyword/schema";

import { ENGINE_IDS } from "./ids";
import { getCountryGroups, isSupportedMarket, supportedMarkets } from "./markets";
import { ACTIVE_ENGINES, ENGINES } from "./registry";

describe("registry", () => {
  it("has a definition for every active engine id", () => {
    expect(ACTIVE_ENGINES.map((e) => e.id)).toEqual([...ENGINE_IDS]);
    for (const engine of ACTIVE_ENGINES) {
      expect(engine.datasetId).toMatch(/^gd_[a-z0-9]+$/);
    }
  });

  it("makes ChatGPT searches that must return sources", () => {
    const input = ENGINES.chatgpt.buildInput({ prompt: "p", index: 3, country: "ZA", language: "en" });
    expect(input).toMatchObject({ url: "https://chatgpt.com/", web_search: true, require_sources: true, index: 3, country: "ZA" });
  });

  it("passes the language to Google AI Mode as hl", () => {
    const input = ENGINES.google_aimode.buildInput({ prompt: "p", index: 1, country: "ZA", language: "af" });
    expect(input).toMatchObject({ url: "https://google.com/aimode", hl: "af" });
  });
});

describe("supported markets", () => {
  it("is the intersection of what every active engine serves", () => {
    const markets = supportedMarkets();
    expect(markets).toContain("ZA");
    expect(markets).toContain("US");
    for (const code of ["NA", "CZ", "CN", "HK"]) expect(markets).not.toContain(code);
    expect(markets).toHaveLength(57);
  });

  it("is wider for a single engine", () => {
    expect(supportedMarkets(["google_aimode"])).toHaveLength(61);
    expect(isSupportedMarket("HK", ["google_aimode"])).toBe(true);
    expect(isSupportedMarket("HK")).toBe(false);
  });

  it("groups the dropdown: popular first, the rest A to Z, no duplicates", () => {
    const { popular, other } = getCountryGroups();
    expect(popular[0].code).toBe("ZA");
    const names = other.map((c) => c.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const all = [...popular, ...other].map((c) => c.code);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(57);
  });
});

describe("keywordInputSchema country check", () => {
  const base = { keyword: "accounting software", language: "en" };

  it("accepts a supported country, in any case", () => {
    expect(keywordInputSchema.safeParse({ ...base, country: "za" }).success).toBe(true);
  });

  it("rejects a country no engine pair can serve", () => {
    const result = keywordInputSchema.safeParse({ ...base, country: "HK" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe("That country isn't supported yet.");
  });

  it("rejects an unknown code", () => {
    const result = keywordInputSchema.safeParse({ ...base, country: "ZZ" });
    expect(result.success).toBe(false);
  });
});
