import type { EngineId } from "./ids";

/** One source an engine showed in its answer, in our own shape. */
export type NormalizedCitation = {
  /** Cleaned: tracking parameters and fragments removed. */
  url: string;
  /** Hostname without "www.", for grouping. */
  host: string;
  title: string | null;
  position: number | null;
  /** True when the engine cited it in the answer; false when it only listed or consulted it. */
  cited: boolean;
};

/** One engine's answer to one prompt, in our own shape. */
export type NormalizedAnswer = {
  engine: EngineId;
  /** The index we sent with the prompt (1-based), echoed back by the engine. */
  promptIndex: number;
  prompt: string;
  text: string;
  citations: NormalizedCitation[];
};

export type EngineInput = Record<string, string | number | boolean>;

export type EngineDefinition = {
  id: EngineId;
  label: string;
  /** Bright Data dataset (scraper) ID. */
  datasetId: string;
  buildInput: (args: {
    prompt: string;
    index: number;
    country: string;
    language: string;
  }) => EngineInput;
  /** Turns one raw record into our shape. Returns null when the record is unusable (for example, an error record). */
  normalize: (record: unknown) => NormalizedAnswer | null;
};
