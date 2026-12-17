import { z } from "zod";

const engineModeSchema = z.enum(["demo", "brightdata"]);

export type EngineMode = z.infer<typeof engineModeSchema>;

/**
 * Which engine produces reports in this environment (the KEYWORD_ENGINE variable).
 * Unset means demo. A typo throws, because silently falling back to demo
 * would show fake data in production.
 */
export function getEngineMode(): EngineMode {
  return engineModeSchema.parse(process.env.KEYWORD_ENGINE || "demo");
}
