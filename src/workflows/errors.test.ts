import { describe, expect, it } from "vitest";

import { isCancellation } from "./errors";

describe("isCancellation", () => {
  it("recognises the errors Workflows raises when it puts a workflow to sleep", () => {
    expect(isCancellation(new Error("RPC stub used after being disposed."))).toBe(true);
    expect(isCancellation(new Error("The invocation was canceled"))).toBe(true);
    expect(isCancellation(new Error("Workflow cancelled"))).toBe(true);
    expect(isCancellation("RPC stub used after being disposed")).toBe(true);
  });

  it("does not treat a timeout or a real failure as cancellation", () => {
    expect(isCancellation(new Error("WorkflowTimeoutError: Execution timed out after 3000ms"))).toBe(false);
    expect(isCancellation(new Error("Bright Data download failed: HTTP 500"))).toBe(false);
    expect(isCancellation(new Error("Connection terminated unexpectedly"))).toBe(false);
  });
});
