/** Client-safe AI definitions (actions, tones, cost model). */

export const AI_ACTIONS = [
  { id: "caption", label: "Generate captions", multi: true },
  { id: "description", label: "Generate description", multi: true },
  { id: "hashtags", label: "Generate hashtags", multi: true },
  { id: "youtube_title", label: "YouTube titles", multi: false },
  { id: "seo_description", label: "SEO description", multi: false },
  { id: "hook", label: "Engaging hooks", multi: true },
  { id: "cta", label: "Calls to action", multi: true },
  { id: "rewrite", label: "Rewrite", multi: true },
  { id: "shorten", label: "Shorten", multi: true },
  { id: "expand", label: "Expand", multi: true },
  { id: "translate_ms_en", label: "Malay → English", multi: true },
  { id: "translate_en_ms", label: "English → Malay", multi: true },
  { id: "adapt", label: "Adapt per platform", multi: true },
] as const;

export type AIAction = (typeof AI_ACTIONS)[number]["id"];

export const TONES = ["PROFESSIONAL", "EDUCATIONAL", "EMOTIONAL", "STORYTELLING", "CASUAL", "HUMOROUS", "MOTIVATIONAL", "PERSUASIVE"] as const;
export type Tone = (typeof TONES)[number];

export const TONE_LABEL: Record<Tone, string> = {
  PROFESSIONAL: "Professional",
  EDUCATIONAL: "Educational",
  EMOTIONAL: "Emotional",
  STORYTELLING: "Storytelling",
  CASUAL: "Casual",
  HUMOROUS: "Humorous",
  MOTIVATIONAL: "Motivational",
  PERSUASIVE: "Persuasive",
};

/** USD per million tokens for the default model (claude-opus-5-5). */
export const AI_PRICING: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-fable-5-2": { input: 8, output: 40 },
};

export function priceFor(model: string) {
  return AI_PRICING[model] ?? AI_PRICING["claude-opus-5-5"];
}

/** Rough pre-flight estimate (≈4 chars per token). Shown to the user before any AI call. */
export function estimateAiCost(model: string, inputChars: number, platformCount: number) {
  const inputTokens = Math.ceil((inputChars + 2600) / 3.5);
  const outputTokens = 350 + 450 * Math.max(1, platformCount);
  const p = priceFor(model);
  const usd = (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
  return { inputTokens, outputTokens, usd, maxUsd: usd * 2 };
}

export type AIVariant = {
  platform: string;
  title: string;
  caption: string;
  description: string;
  hashtags: string[];
  hook: string;
  cta: string;
};

export type AIResult = {
  variants: AIVariant[];
  notes: string;
  demo: boolean;
  costUsd: number;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  generationId?: string;
};
