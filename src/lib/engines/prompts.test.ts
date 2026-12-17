import { describe, expect, it } from "vitest";

import type { KeywordInput } from "@/lib/keyword/schema";

import { buildPrompts, MAX_PROMPTS } from "./prompts";

const input: KeywordInput = { keyword: "  accounting software ", language: "en", country: "ZA" };

describe("buildPrompts", () => {
  it("builds one prompt per intent, 1-based, with the country name", () => {
    const prompts = buildPrompts(input);
    expect(prompts).toHaveLength(MAX_PROMPTS);
    expect(prompts.map((p) => p.index)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(prompts[0].text).toBe("What is the best accounting software in South Africa?");
    expect(new Set(prompts.map((p) => p.text)).size).toBe(MAX_PROMPTS);
  });

  it("clamps the count", () => {
    expect(buildPrompts(input, 3)).toHaveLength(3);
    expect(buildPrompts(input, 0)).toHaveLength(1);
    expect(buildPrompts(input, 99)).toHaveLength(MAX_PROMPTS);
  });

  it("asks for another language when it isn't English", () => {
    const [first] = buildPrompts({ ...input, language: "fr" }, 1);
    expect(first.text.endsWith(" Answer in French.")).toBe(true);
  });
});
