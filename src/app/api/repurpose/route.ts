import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { aiGenerate, type AIRequest } from "@/lib/ai/generate";
import { demoGenerate } from "@/lib/ai/demo";
import { hasFfmpeg, transcodeClip } from "@/lib/media/probe";
import { storeBufferAsset } from "@/lib/media/service";
import { storage } from "@/lib/storage";
import { createPost, serializePost } from "@/lib/posts";
import { PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { promises as fs } from "node:fs";

const schema = z.object({
  assetId: z.string(),
  topic: z.string().max(4000).default(""),
  tone: z.enum(["PROFESSIONAL", "EDUCATIONAL", "EMOTIONAL", "STORYTELLING", "CASUAL", "HUMOROUS", "MOTIVATIONAL", "PERSUASIVE"]).default("EDUCATIONAL"),
  language: z.enum(["en", "ms", "mixed"]).default("en"),
  useAi: z.boolean().default(true),
  variations: z
    .array(
      z.object({
        key: z.enum(["TIKTOK", "INSTAGRAM_REEL", "FACEBOOK_VIDEO", "YOUTUBE_SHORT", "THREADS_TEXT", "FACEBOOK_EDU"]),
        startSec: z.number().min(0).default(0),
        endSec: z.number().min(0).optional(),
        aspect: z.enum(["original", "9:16", "1:1", "4:5", "16:9"]).default("original"),
      }),
    )
    .min(1)
    .max(6),
});

const VARIATION: Record<string, { platform: PlatformId; label: string; contentType: "VIDEO" | "SHORT_VIDEO" | "TEXT"; video: boolean; maxSec?: number }> = {
  TIKTOK: { platform: "TIKTOK", label: "TikTok short", contentType: "SHORT_VIDEO", video: true, maxSec: 600 },
  INSTAGRAM_REEL: { platform: "INSTAGRAM", label: "Instagram Reel", contentType: "SHORT_VIDEO", video: true, maxSec: 900 },
  FACEBOOK_VIDEO: { platform: "FACEBOOK_PAGE", label: "Facebook video", contentType: "VIDEO", video: true },
  YOUTUBE_SHORT: { platform: "YOUTUBE", label: "YouTube Short", contentType: "SHORT_VIDEO", video: true, maxSec: 180 },
  THREADS_TEXT: { platform: "THREADS", label: "Threads summary", contentType: "TEXT", video: false },
  FACEBOOK_EDU: { platform: "FACEBOOK_PAGE", label: "Facebook educational post", contentType: "TEXT", video: false },
};

/**
 * Turn one long video into platform-native variations. Everything is created as a DRAFT that
 * needs explicit approval – nothing is published automatically.
 */
export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, schema);
  const source = await db.mediaAsset.findFirst({ where: { id: body.assetId, userId: user.id, type: "VIDEO" } });
  if (!source) throw new HttpError(404, "Source video not found");
  const ffmpeg = await hasFfmpeg();

  // 1. Captions (one AI call for all platforms)
  const platforms = [...new Set(body.variations.map((v) => VARIATION[v.key].platform))];
  const aiReq: AIRequest = {
    action: "caption",
    tone: body.tone,
    platforms,
    topic: `${body.topic || source.name}\n\nThis is a repurposed clip from a longer video${source.durationSec ? ` (${Math.round(source.durationSec)}s)` : ""}. Write a hook-first native caption per platform. For THREADS write a standalone text summary (no video). For FACEBOOK_PAGE write an educational post that teaches the key points.`,
    text: "",
    language: body.language,
    count: 1,
  };
  // useAi=false → labelled offline templates (free); otherwise the AI budget/estimate rules apply.
  const ai = body.useAi ? await aiGenerate(user.id, aiReq) : { ...demoGenerate({ ...aiReq, topic: body.topic || source.name }, platforms), costUsd: 0 };

  // 2. Parent "original" draft groups the variations
  const parent = await createPost(user.id, {
    title: `Original: ${source.name}`,
    caption: body.topic,
    hashtags: [],
    contentType: "VIDEO",
    mediaIds: [source.id],
    platforms: [],
  });

  const created = [];
  const warnings: string[] = [];
  for (const v of body.variations) {
    const spec = VARIATION[v.key];
    const meta = PLATFORM_META[spec.platform];
    let mediaIds: string[] = [];
    if (spec.video) {
      const end = Math.min(v.endSec ?? source.durationSec ?? 60, spec.maxSec ? v.startSec + spec.maxSec : Number.MAX_SAFE_INTEGER, source.durationSec ?? Number.MAX_SAFE_INTEGER);
      const needsCut = v.startSec > 0 || (source.durationSec != null && end < source.durationSec - 0.5) || v.aspect !== "original";
      if (needsCut && ffmpeg) {
        const local = await storage().toLocalFile(source.storageKey);
        try {
          const out = await transcodeClip(local.path, { startSec: v.startSec, endSec: end, aspect: v.aspect });
          const buf = await fs.readFile(out);
          await fs.rm(out, { force: true });
          const asset = await storeBufferAsset(user.id, buf, {
            prefix: "repurpose",
            mimeType: "video/mp4",
            name: `${source.name} – ${spec.label}`,
            category: "REELS",
            source: "REPURPOSE",
            tags: ["repurposed", spec.platform.toLowerCase()],
            meta: { sourceAssetId: source.id, startSec: v.startSec, endSec: end, aspect: v.aspect },
          });
          mediaIds = [asset.id];
        } finally {
          await local.cleanup();
        }
      } else {
        if (needsCut) warnings.push(`${spec.label}: ffmpeg is not installed, so the original video is used without trimming/reframing.`);
        mediaIds = [source.id];
      }
    }
    const variant = ai.variants.find((x) => x.platform === spec.platform) ?? ai.variants[0];
    const caption = [variant?.hook && !variant.caption.startsWith(variant.hook) ? variant.hook : "", variant?.caption ?? ""].filter(Boolean).join("\n\n");
    const post = await createPost(
      user.id,
      {
        title: spec.platform === "YOUTUBE" ? variant?.title || source.name : `${spec.label}: ${source.name}`,
        caption,
        description: spec.platform === "YOUTUBE" ? variant?.description || caption : null,
        hashtags: variant?.hashtags ?? [],
        cta: variant?.cta || null,
        contentType: spec.contentType,
        mediaIds,
        platforms: [
          {
            platform: spec.platform,
            enabled: true,
            title: spec.platform === "YOUTUBE" ? (variant?.title || source.name).slice(0, 100) : null,
            caption,
            description: spec.platform === "YOUTUBE" ? variant?.description || caption : null,
            hashtags: (variant?.hashtags ?? []).slice(0, meta.hashtagMax ?? 30),
            settings: spec.platform === "YOUTUBE" ? { privacyStatus: "private", madeForKids: false, categoryId: "27" } : spec.platform === "TIKTOK" ? { mode: "DRAFT" } : {},
          },
        ],
      },
      { sourcePostId: parent.id, needsApproval: true },
    );
    created.push(serializePost(post));
  }
  return json({ parent: serializePost(parent), variations: created, warnings, ai: { demo: ai.demo, costUsd: ai.costUsd, notes: ai.notes } }, { status: 201 });
}, { limit: 10 });

export const maxDuration = 300;
