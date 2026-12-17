import { ENGINE_IDS, type EngineId } from "./ids";
import { normalizeAiMode, normalizeChatGpt } from "./normalize";
import type { EngineDefinition } from "./types";

/**
 * The engines we query. Engine availability is data, not code: retiring one is a change here
 * (and in ids.ts), and the report builder works from whichever engines return.
 *
 * Dataset IDs are Bright Data scraper IDs from the live catalogue (checked 2026-12-14).
 * Perplexity and Grok are deliberately absent: Bright Data lists them as unavailable.
 */
export const ENGINES: Record<EngineId, EngineDefinition> = {
  chatgpt: {
    id: "chatgpt",
    label: "ChatGPT Search",
    datasetId: "gd_m7aof0k82r803d5bjm",
    buildInput: ({ prompt, index, country }) => ({
      url: "https://chatgpt.com/",
      prompt,
      index,
      country,
      // Without these the model may answer without searching, and returns no sources.
      web_search: true,
      require_sources: true,
    }),
    normalize: normalizeChatGpt,
  },
  google_aimode: {
    id: "google_aimode",
    label: "Google AI Mode",
    datasetId: "gd_mcswdt6z2elth3zqr2",
    buildInput: ({ prompt, index, country, language }) => ({
      url: "https://google.com/aimode",
      prompt,
      index,
      country,
      hl: language,
    }),
    normalize: normalizeAiMode,
  },
};

export const ACTIVE_ENGINES = ENGINE_IDS.map((id) => ENGINES[id]);
