import { countryName } from "@/lib/countries";
import { LANGUAGES, type KeywordInput } from "@/lib/keyword/schema";

export const PROMPT_INTENTS = [
  "recommendation",
  "comparison",
  "pricing",
  "selection",
  "pros-cons",
  "problems",
  "beginner",
  "expert",
] as const;

export type PromptIntent = (typeof PROMPT_INTENTS)[number];

export type ResearchPrompt = {
  /** 1-based. Sent to the engine and echoed back, so answers map back to prompts. */
  index: number;
  intent: PromptIntent;
  text: string;
};

const TEMPLATES: Record<PromptIntent, (keyword: string, country: string) => string> = {
  recommendation: (k, c) => `What is the best ${k} in ${c}?`,
  comparison: (k, c) => `Compare the top ${k} options available in ${c}.`,
  pricing: (k, c) => `How much does ${k} cost in ${c}?`,
  selection: (k, c) => `How do I choose the right ${k} in ${c}?`,
  "pros-cons": (k) => `What are the pros and cons of ${k}?`,
  problems: (k) => `What are the most common problems with ${k}, and how do people solve them?`,
  beginner: (k, c) => `I'm new to ${k}. Where should I start in ${c}?`,
  expert: (k, c) => `Which ${k} do experts recommend in ${c}, and why?`,
};

export const MAX_PROMPTS = PROMPT_INTENTS.length;

/**
 * Turns one keyword into the set of questions people actually ask, one per intent.
 * Prompts are English; for another language we ask the engine to answer in it.
 */
export function buildPrompts(input: KeywordInput, count: number = MAX_PROMPTS): ResearchPrompt[] {
  const keyword = input.keyword.trim();
  const country = countryName(input.country);
  const suffix = input.language === "en" ? "" : ` Answer in ${LANGUAGES[input.language]}.`;
  const size = Math.max(1, Math.min(count, MAX_PROMPTS));

  return PROMPT_INTENTS.slice(0, size).map((intent, i) => ({
    index: i + 1,
    intent,
    text: `${TEMPLATES[intent](keyword, country)}${suffix}`,
  }));
}
