import { describe, expect, it } from "vitest";

import { safeEqual } from "./safe-equal";

describe("safeEqual", () => {
  it("matches identical strings", async () => {
    expect(await safeEqual("Bearer s3cret", "Bearer s3cret")).toBe(true);
  });

  it("rejects different strings, including different lengths and a shared prefix", async () => {
    expect(await safeEqual("Bearer s3cret", "Bearer s3creT")).toBe(false);
    expect(await safeEqual("Bearer s3cret", "Bearer s3cret!")).toBe(false);
    expect(await safeEqual("Bearer s3cret", "")).toBe(false);
  });
});
