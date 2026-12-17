import { afterEach, describe, expect, it, vi } from "vitest";

import { getEngineMode } from "./engine-mode";

afterEach(() => vi.unstubAllEnvs());

describe("getEngineMode", () => {
  it("defaults to demo when unset or empty", () => {
    vi.stubEnv("KEYWORD_ENGINE", "");
    expect(getEngineMode()).toBe("demo");
  });

  it("accepts the two known modes", () => {
    vi.stubEnv("KEYWORD_ENGINE", "brightdata");
    expect(getEngineMode()).toBe("brightdata");
    vi.stubEnv("KEYWORD_ENGINE", "demo");
    expect(getEngineMode()).toBe("demo");
  });

  it("throws on a typo instead of silently serving demo data", () => {
    vi.stubEnv("KEYWORD_ENGINE", "brigthdata");
    expect(() => getEngineMode()).toThrow();
  });
});
