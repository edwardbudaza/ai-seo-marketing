/** Engines that are switched on. Adding or retiring one starts here and in registry.ts. */
export const ENGINE_IDS = ["chatgpt", "google_aimode"] as const;

export type EngineId = (typeof ENGINE_IDS)[number];
