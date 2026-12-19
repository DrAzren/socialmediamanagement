import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { db } from "../db";
import { env } from "../env";
import { HttpError } from "../api";
import { PLATFORM_META, type PlatformId } from "../platforms/meta";
import { estimateAiCost, priceFor, TONE_LABEL, type AIAction, type AIResult, type AIVariant, type Tone } from "./shared";
import { demoGenerate } from "./demo";

export const aiRequestSchema = z.object({
  action: z.enum(["caption", "description", "hashtags", "youtube_title", "seo_description", "hook", "cta", "rewrite", "shorten", "expand", "translate_ms_en", "translate_en_ms", "adapt"]),
  tone: z.enum(["PROFESSIONAL", "EDUCATIONAL", "EMOTIONAL", "STORYTELLING", "CASUAL", "HUMOROUS", "MOTIVATIONAL", "PERSUASIVE"]).default("PROFESSIONAL"),
  platforms: z.array(z.enum(["FACEBOOK_PROFILE", "FACEBOOK_PAGE", "INSTAGRAM", "THREADS", "YOUTUBE", "TIKTOK"])).max(6).default([]),
  topic: z.string().max(4000).default(""),
  text: z.string().max(20000).default(""),
  language: z.enum(["en", "ms", "mixed"]).default("en"),
  styleId: z.string().optional(),
  mediaContext: z.string().max(1000).optional(),
  count: z.number().int().min(1).max(5).default(1),
});
export type AIRequest = z.infer<typeof aiRequestSchema>;

const variantSchema = {
  type: "object",
  additionalProperties: false,
  required: ["platform", "title", "caption", "description", "hashtags", "hook", "cta"],
  properties: {
    platform: { type: "string", description: "Platform id this variant is written for, or GENERAL" },
    title: { type: "string" },
    caption: { type: "string" },
    description: { type: "string" },
    hashtags: { type: "array", items: { type: "string" } },
    hook: { type: "string" },
    cta: { type: "string" },
  },
} as const;

const outputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["variants", "notes"],
  properties: { variants: { type: "array", items: variantSchema }, notes: { type: "string" } },
} as const;

const parsedSchema = z.object({
  variants: z.array(z.object({ platform: z.string(), title: z.string(), caption: z.string(), description: z.string(), hashtags: z.array(z.string()), hook: z.string(), cta: z.string() })),
  notes: z.string(),
});

const SYSTEM = `You are the writing assistant inside AZREN SOCIAL HUB, a personal brand's social media command center (Malaysia-based creator; content often covers education, personal branding and mental-health awareness).

Write social copy that sounds like a real person, not a brand bot. Rules:
- Every platform gets its own version that fits how people actually use that platform. Never paste the same caption everywhere.
- Respect hard limits: Threads 500 characters and at most one hashtag; Instagram 2,200 characters and at most 30 hashtags (5 or fewer is better); YouTube titles at most 100 characters with no "<" or ">"; TikTok captions short and punchy with the hook first.
- Facebook (page and profile): conversational, line breaks for readability, 0–3 hashtags.
- YouTube: "title" is the video title, "description" is the full description with the hook in the first two lines; put keywords naturally, hashtags go in "hashtags".
- Hashtags are returned without spaces, each starting with #, relevant and specific (mix broad and niche). Do not repeat them inside "caption" unless the platform style demands it.
- For mental-health topics: be compassionate, avoid clinical claims or diagnosis, and never give crisis instructions beyond suggesting professional help or local helplines (Malaysia: Befrienders KL 03-7627 2929).
- Malay output must be natural Bahasa Malaysia (not Indonesian).
- Leave a field as an empty string when it does not apply to the requested action. Put any caveats in "notes".`;

function actionInstruction(req: AIRequest): string {
  const t = req.text.trim();
  switch (req.action) {
    case "caption":
      return `Write ${req.count > 1 ? `${req.count} alternative ` : ""}captions about the topic. Include a hook, CTA and hashtags for each platform.`;
    case "description":
      return "Write a full post description (longer-form body copy) for each platform.";
    case "hashtags":
      return "Generate the best hashtags for each platform (respect the per-platform limits). Leave caption empty.";
    case "youtube_title":
      return `Write ${Math.max(req.count, 3)} YouTube title options (≤ 100 chars, curiosity + keyword). Return each as a separate variant with platform YOUTUBE and only "title" filled.`;
    case "seo_description":
      return "Write a YouTube SEO description: hook in the first 150 characters, keyword-rich summary, chapters placeholder if relevant, CTA and links placeholder. Put it in \"description\" and suggest a title.";
    case "hook":
      return `Write ${Math.max(req.count, 3)} scroll-stopping opening hooks (one per variant, in "hook").`;
    case "cta":
      return `Write ${Math.max(req.count, 3)} calls to action that fit the content (one per variant, in "cta").`;
    case "rewrite":
      return `Rewrite this text in the chosen tone, keeping its meaning:\n"""${t}"""`;
    case "shorten":
      return `Shorten this text while keeping the core message and hook:\n"""${t}"""`;
    case "expand":
      return `Expand this text with more value, detail and a clear CTA:\n"""${t}"""`;
    case "translate_ms_en":
      return `Translate this Malay text into natural English, adapting idioms rather than translating word-for-word:\n"""${t}"""`;
    case "translate_en_ms":
      return `Translate this English text into natural Bahasa Malaysia, adapting idioms rather than translating word-for-word:\n"""${t}"""`;
    case "adapt":
      return `Adapt this original caption into a native version for each platform:\n"""${t}"""`;
  }
}

async function monthSpend(userId: string): Promise<number> {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const agg = await db.aIContentGeneration.aggregate({ where: { userId, createdAt: { gte: start } }, _sum: { costUsd: true } });
  return Number(agg._sum.costUsd ?? 0);
}

export async function aiEstimate(userId: string, req: AIRequest) {
  const est = estimateAiCost(env.aiModel, req.topic.length + req.text.length, req.platforms.length || 1);
  const settings = await db.userSettings.findUnique({ where: { userId } });
  const limit = Number(settings?.aiMonthlyLimitUsd ?? 10);
  const spent = await monthSpend(userId);
  return { ...est, model: env.aiModel, demo: !env.anthropicKey, monthSpentUsd: spent, monthLimitUsd: limit, remainingUsd: Math.max(0, limit - spent) };
}

export async function aiGenerate(userId: string, req: AIRequest): Promise<AIResult> {
  const style = req.styleId ? await db.writingStyle.findFirst({ where: { id: req.styleId, userId } }) : null;
  const platforms = (req.platforms.length ? req.platforms : ["INSTAGRAM"]) as PlatformId[];

  if (!env.anthropicKey) {
    if (req.action.startsWith("translate")) {
      throw new HttpError(400, "Translation needs an AI provider. Add ANTHROPIC_API_KEY in your environment (Settings → Integrations).");
    }
    const result = demoGenerate(req, platforms);
    const gen = await db.aIContentGeneration.create({
      data: { userId, action: req.action, tone: req.tone, platforms, input: req as object, output: result as object, provider: "offline-template", isDemo: true, costUsd: 0 },
    });
    return { ...result, generationId: gen.id };
  }

  const est = await aiEstimate(userId, req);
  if (est.monthSpentUsd + est.usd > est.monthLimitUsd) {
    throw new HttpError(402, `Monthly AI budget reached ($${est.monthSpentUsd.toFixed(2)} of $${est.monthLimitUsd.toFixed(2)}). Raise the limit in Settings.`);
  }

  const platformLines = platforms
    .map((p) => {
      const m = PLATFORM_META[p];
      return `- ${p} (${m.name}): caption limit ${m.captionMax} chars${m.hashtagMax ? `, max ${m.hashtagMax} hashtags` : ""}${m.titleMax ? `, title ≤ ${m.titleMax}` : ""}`;
    })
    .join("\n");

  const user = [
    `Action: ${actionInstruction(req)}`,
    req.topic ? `Topic / brief: ${req.topic}` : null,
    req.mediaContext ? `Media: ${req.mediaContext}` : null,
    `Tone: ${TONE_LABEL[req.tone as Tone]}`,
    `Output language: ${req.language === "ms" ? "Bahasa Malaysia" : req.language === "mixed" ? "Natural Malaysian English with occasional Malay (rojak), as locals write" : "English"}${req.action === "translate_ms_en" ? " (English)" : req.action === "translate_en_ms" ? " (Bahasa Malaysia)" : ""}`,
    style ? `Saved writing style "${style.name}": ${style.instructions}${style.sample ? `\nExample of this voice:\n"""${style.sample}"""` : ""}` : null,
    `Platforms (return one variant per platform unless the action asks for options):\n${platformLines}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  const client = new Anthropic({ apiKey: env.anthropicKey });
  let response;
  try {
    response = await client.beta.messages.create({
      model: env.aiModel,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: "low", format: { type: "json_schema", schema: outputSchema as unknown as Record<string, unknown> } },
      system: SYSTEM,
      messages: [{ role: "user", content: user }],
    });
  } catch (err) {
    const message =
      err instanceof Anthropic.RateLimitError
        ? "AI provider rate limit reached – try again in a minute."
        : err instanceof Anthropic.AuthenticationError
          ? "ANTHROPIC_API_KEY was rejected – check the key."
          : err instanceof Anthropic.APIError
            ? `AI provider error: ${err.message}`
            : `AI request failed: ${err instanceof Error ? err.message : String(err)}`;
    await db.aIContentGeneration.create({ data: { userId, action: req.action, tone: req.tone, platforms, input: req as object, provider: "anthropic", model: env.aiModel, error: message } });
    throw new HttpError(502, message);
  }

  const price = priceFor(response.model ?? env.aiModel);
  const inputTokens = response.usage.input_tokens + (response.usage.cache_creation_input_tokens ?? 0) + (response.usage.cache_read_input_tokens ?? 0);
  const outputTokens = response.usage.output_tokens;
  const costUsd = (inputTokens * price.input + outputTokens * price.output) / 1_000_000;

  if (response.stop_reason === "refusal") {
    await db.aIContentGeneration.create({ data: { userId, action: req.action, tone: req.tone, platforms, input: req as object, provider: "anthropic", model: response.model, inputTokens, outputTokens, costUsd, error: "refused" } });
    throw new HttpError(422, "The AI declined this request. Try rephrasing the brief.");
  }
  const text = response.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  let parsed: z.infer<typeof parsedSchema>;
  try {
    parsed = parsedSchema.parse(JSON.parse(text));
  } catch {
    await db.aIContentGeneration.create({ data: { userId, action: req.action, tone: req.tone, platforms, input: req as object, provider: "anthropic", model: response.model, inputTokens, outputTokens, costUsd, error: `unparseable output (stop_reason=${response.stop_reason})` } });
    throw new HttpError(502, response.stop_reason === "max_tokens" ? "AI output was cut off – try fewer platforms." : "AI returned an unexpected format – please try again.");
  }
  const variants: AIVariant[] = parsed.variants.map((v) => ({ ...v, hashtags: v.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")) }));
  const result: AIResult = { variants, notes: parsed.notes, demo: false, costUsd, model: response.model, inputTokens, outputTokens };
  const gen = await db.aIContentGeneration.create({
    data: { userId, action: req.action, tone: req.tone, platforms, input: req as object, output: result as object, provider: "anthropic", model: response.model, inputTokens, outputTokens, costUsd },
  });
  return { ...result, generationId: gen.id };
}
