import { describe, expect, it } from "vitest";

import { ENGINE_IDS } from "@/lib/engines/ids";

import { vendorEventType } from "./params";

// Cloudflare's rule for workflow event types (the local runtime is more lenient, so this test is the guard).
const EVENT_TYPE_PATTERN = /^[a-zA-Z0-9_][a-zA-Z0-9_-]*$/;

describe("vendorEventType", () => {
  it("gives every engine its own event type", () => {
    const types = ENGINE_IDS.map(vendorEventType);
    expect(new Set(types).size).toBe(ENGINE_IDS.length);
  });

  it("only uses characters Cloudflare accepts, within 100 characters", () => {
    for (const type of ENGINE_IDS.map(vendorEventType)) {
      expect(type).toMatch(EVENT_TYPE_PATTERN);
      expect(type.length).toBeLessThanOrEqual(100);
    }
  });
});
