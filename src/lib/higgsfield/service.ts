import { db } from "../db";
import { env } from "../env";
import { HttpError } from "../api";
import { storage, newStorageKey } from "../storage";
import { extractFrame, probeImage, probeVideo } from "../media/probe";
import { notify } from "../notify";
import { hfModel, type HFModel } from "./catalog";
import type { MediaCategory } from "@/generated/prisma/client";

const BASE = "https://api.higgsfield.ai";

function authHeader(): Record<string, string> {
  if (!env.higgsfieldKeyId || !env.higgsfieldKeySecret) {
    throw new HttpError(400, "Higgsfield API credentials are not configured. Add HIGGSFIELD_API_KEY_ID and HIGGSFIELD_API_KEY_SECRET (from console.higgsfield.ai). Note: API access is billed from your Higgsfield API balance, separately from app subscriptions.");
  }
  return { authorization: `Key ${env.higgsfieldKeyId}:${env.higgsfieldKeySecret}`, "content-type": "application/json", accept: "application/json" };
}

async function hf<T>(path: string, init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const res = await fetch(path.startsWith("http") ? path : `${BASE}/${path.replace(/^\//, "")}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: { ...authHeader(), ...(init.headers ?? {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(60_000),
  });
  const text = await res.text();
  let body: unknown = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { raw: text };
  }
  if (!res.ok) {
    const detail = (body as { detail?: unknown }).detail;
    const msg = typeof detail === "string" ? detail : typeof detail === "object" && detail ? (detail as { message?: string }).message ?? JSON.stringify(detail) : `HTTP ${res.status}`;
    if (res.status === 401) throw new HttpError(401, `Higgsfield rejected the API credentials: ${msg}`);
    if (res.status === 429) throw new HttpError(429, `Higgsfield queue is full – retry in ${res.headers.get("retry-after") ?? "30"}s. (${msg})`);
    if ([404, 423, 503].includes(res.status)) throw new HttpError(res.status, `Model unavailable for this Higgsfield account: ${msg}`);
    throw new HttpError(res.status >= 500 ? 502 : 400, `Higgsfield error: ${msg}`);
  }
  return body as T;
}

export const generationInput = (m: HFModel, prompt: string, params: Record<string, unknown>, imageUrl?: string) => {
  const input: Record<string, unknown> = { prompt };
  for (const p of m.params) {
    const v = params[p.key];
    if (v === undefined || v === null || v === "") continue;
    if (p.type === "select") {
      if (!p.options.map(String).includes(String(v))) throw new HttpError(400, `Invalid ${p.label}: ${String(v)}`);
      input[p.key] = typeof p.options[0] === "number" ? Number(v) : String(v);
    } else if (p.type === "boolean") input[p.key] = Boolean(v);
    else input[p.key] = Math.min(p.max, Math.max(p.min, Number(v)));
  }
  if (m.needsImage) {
    if (!imageUrl) throw new HttpError(400, "This model needs a source image.");
    input.image_url = imageUrl;
  }
  return input;
};

export function monthStart() {
  const d = new Date();
  d.setUTCDate(1);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

/** Spend = charged completed generations + estimates reserved by in-flight generations. */
export async function higgsfieldBudget(userId: string) {
  const since = monthStart();
  const [charged, reserved, settings] = await Promise.all([
    db.higgsfieldGeneration.aggregate({ where: { userId, createdAt: { gte: since }, status: "COMPLETED" }, _sum: { chargedUsd: true } }),
    db.higgsfieldGeneration.aggregate({ where: { userId, createdAt: { gte: since }, status: { in: ["QUEUED", "IN_PROGRESS"] } }, _sum: { estimatedCostUsd: true } }),
    db.userSettings.findUnique({ where: { userId } }),
  ]);
  const spent = Number(charged._sum.chargedUsd ?? 0);
  const pending = Number(reserved._sum.estimatedCostUsd ?? 0);
  const limit = Number(settings?.higgsfieldMonthlyLimitUsd ?? 20);
  return { spentUsd: spent, reservedUsd: pending, limitUsd: limit, remainingUsd: Math.max(0, limit - spent - pending) };
}

async function sourceImageUrl(userId: string, assetId?: string) {
  if (!assetId) return undefined;
  const asset = await db.mediaAsset.findFirst({ where: { id: assetId, userId, type: "IMAGE" } });
  if (!asset) throw new HttpError(404, "Source image not found");
  return storage().publicUrl(asset.storageKey, 3600 * 6);
}

/** Ask Higgsfield what a generation will cost. No credits are spent. */
export async function estimateGeneration(userId: string, modelId: string, prompt: string, params: Record<string, unknown>, sourceAssetId?: string) {
  const m = hfModel(modelId);
  if (!m) throw new HttpError(400, "Unknown model");
  const input = generationInput(m, prompt || "estimate", params, m.needsImage ? (await sourceImageUrl(userId, sourceAssetId)) ?? "https://example.com/placeholder.jpg" : undefined);
  const quote = await hf<{ usd?: string | number }>(`estimate/${m.endpoint}`, { body: input });
  const usd = Number(quote.usd);
  if (!Number.isFinite(usd)) throw new HttpError(502, "Higgsfield returned no price for this request.");
  const budget = await higgsfieldBudget(userId);
  return { usd, budget, withinBudget: usd <= budget.remainingUsd };
}

export async function submitGeneration(
  userId: string,
  args: { modelId: string; prompt: string; params: Record<string, unknown>; sourceAssetId?: string; confirmedUsd: number; category: MediaCategory },
) {
  const m = hfModel(args.modelId);
  if (!m) throw new HttpError(400, "Unknown model");
  if (!args.prompt.trim()) throw new HttpError(400, "Describe what you want to generate.");
  // Re-quote server-side: the user confirmed a price, never charge more than that.
  const { usd, budget } = await estimateGeneration(userId, args.modelId, args.prompt, args.params, args.sourceAssetId);
  if (usd > args.confirmedUsd + 0.0001) throw new HttpError(409, `Price changed to $${usd.toFixed(3)} (you confirmed $${args.confirmedUsd.toFixed(3)}). Review and confirm again.`);
  if (usd > budget.remainingUsd) throw new HttpError(402, `This generation ($${usd.toFixed(3)}) exceeds your remaining monthly Higgsfield budget ($${budget.remainingUsd.toFixed(2)}).`);

  const input = generationInput(m, args.prompt, args.params, await sourceImageUrl(userId, args.sourceAssetId));
  const idempotencyKey = crypto.randomUUID();
  const gen = await db.higgsfieldGeneration.create({
    data: { userId, kind: m.kind, modelId: m.id, endpoint: m.endpoint, prompt: args.prompt, params: input as object, category: args.category, status: "QUEUED", idempotencyKey, estimatedCostUsd: usd },
  });
  const webhook = env.higgsfieldWebhookSecret && !/localhost|127\.0\.0\.1/.test(env.appUrl) ? `?hf_webhook=${encodeURIComponent(`${env.appUrl}/api/webhooks/higgsfield`)}` : "";
  try {
    const r = await hf<{ request_id: string; status: string }>(`${m.endpoint}${webhook}`, { body: input, headers: { "idempotency-key": idempotencyKey } });
    await db.higgsfieldGeneration.update({ where: { id: gen.id }, data: { requestId: r.request_id, submittedAt: new Date(), status: r.status === "in_progress" ? "IN_PROGRESS" : "QUEUED" } });
    await db.scheduledJob.create({ data: { type: "HIGGSFIELD_POLL", refId: gen.id, runAt: new Date(Date.now() + 15_000), maxAttempts: 1 } });
  } catch (err) {
    await db.higgsfieldGeneration.update({ where: { id: gen.id }, data: { status: "FAILED", error: err instanceof Error ? err.message : String(err), completedAt: new Date() } });
    throw err;
  }
  return db.higgsfieldGeneration.findUniqueOrThrow({ where: { id: gen.id } });
}

type StatusBody = { status: string; error?: string; images?: { url: string }[]; video?: { url: string }; payload?: { images?: { url: string }[]; video?: { url: string } } | null };

/** Poll Higgsfield and, when finished, store outputs in our own storage (Higgsfield deletes them after 7 days). */
export async function pollGeneration(genId: string, pushed?: StatusBody) {
  const gen = await db.higgsfieldGeneration.findUnique({ where: { id: genId } });
  if (!gen || !gen.requestId || ["COMPLETED", "FAILED", "NSFW", "CANCELED"].includes(gen.status)) return gen;
  const body = pushed ?? (await hf<StatusBody>(`requests/${gen.requestId}/status`));
  const status = body.status;
  if (status === "completed") {
    const images = body.images ?? body.payload?.images ?? [];
    const video = body.video ?? body.payload?.video;
    const urls = video ? [video.url] : images.map((i) => i.url);
    const assetIds: string[] = [];
    for (const [i, url] of urls.entries()) {
      const res = await fetch(url, { signal: AbortSignal.timeout(120_000) });
      if (!res.ok) throw new Error(`Could not download Higgsfield output (${res.status})`);
      const buf = Buffer.from(await res.arrayBuffer());
      const mime = res.headers.get("content-type")?.split(";")[0] || (video ? "video/mp4" : "image/png");
      const key = newStorageKey("higgsfield", mime);
      await storage().put(key, buf, mime);
      let info: { width?: number; height?: number; durationSec?: number } = {};
      let posterKey: string | undefined;
      if (gen.kind === "IMAGE") info = await probeImage(buf).catch(() => ({}));
      else {
        const local = await storage().toLocalFile(key);
        try {
          info = await probeVideo(local.path).catch(() => ({}));
          const frame = await extractFrame(local.path, 0.5);
          if (frame) {
            posterKey = newStorageKey("posters", "image/jpeg");
            await storage().put(posterKey, frame, "image/jpeg");
          }
        } finally {
          await local.cleanup();
        }
      }
      const asset = await db.mediaAsset.create({
        data: {
          userId: gen.userId,
          type: gen.kind,
          category: gen.category,
          source: "HIGGSFIELD",
          name: `${gen.prompt.slice(0, 48)}${urls.length > 1 ? ` (${i + 1})` : ""}`,
          mimeType: mime,
          sizeBytes: buf.length,
          width: info.width,
          height: info.height,
          durationSec: info.durationSec,
          storageKey: key,
          posterKey,
          tags: ["higgsfield", gen.modelId],
          meta: { prompt: gen.prompt, model: gen.modelId, requestId: gen.requestId },
        },
      });
      assetIds.push(asset.id);
    }
    await db.higgsfieldGeneration.update({
      where: { id: gen.id },
      data: { status: "COMPLETED", outputUrls: urls, assetIds, chargedUsd: gen.estimatedCostUsd, completedAt: new Date(), pollCount: { increment: 1 } },
    });
    await notify(gen.userId, { type: "higgsfield", title: "AI creative ready", body: gen.prompt.slice(0, 120), link: "/studio" });
  } else if (status === "failed" || status === "nsfw" || status === "canceled") {
    await db.higgsfieldGeneration.update({
      where: { id: gen.id },
      data: {
        status: status === "failed" ? "FAILED" : status === "nsfw" ? "NSFW" : "CANCELED",
        error: body.error ?? (status === "nsfw" ? "Blocked by Higgsfield content moderation (not charged)" : status === "canceled" ? "Canceled (refunded)" : "Generation failed (not charged)"),
        chargedUsd: 0,
        completedAt: new Date(),
        pollCount: { increment: 1 },
      },
    });
    if (status !== "canceled") await notify(gen.userId, { type: "higgsfield", title: "AI generation failed", body: body.error ?? status, link: "/studio" });
  } else {
    const updated = await db.higgsfieldGeneration.update({
      where: { id: gen.id },
      data: { status: status === "in_progress" ? "IN_PROGRESS" : "QUEUED", pollCount: { increment: 1 } },
    });
    if (!pushed) {
      if (updated.pollCount > 240) {
        await db.higgsfieldGeneration.update({ where: { id: gen.id }, data: { status: "FAILED", error: "Timed out waiting for Higgsfield", completedAt: new Date() } });
      } else {
        const delay = Math.min(60_000, 5_000 + updated.pollCount * 2_000);
        await db.scheduledJob.create({ data: { type: "HIGGSFIELD_POLL", refId: gen.id, runAt: new Date(Date.now() + delay), maxAttempts: 1 } });
      }
    }
  }
  return db.higgsfieldGeneration.findUnique({ where: { id: gen.id } });
}

export async function cancelGeneration(userId: string, genId: string) {
  const gen = await db.higgsfieldGeneration.findFirst({ where: { id: genId, userId } });
  if (!gen?.requestId) throw new HttpError(404, "Generation not found");
  if (gen.status !== "QUEUED") throw new HttpError(400, "Only queued generations can be canceled (Higgsfield rejects cancel once processing has started).");
  await hf(`requests/${gen.requestId}/cancel`, { method: "POST" });
  await db.higgsfieldGeneration.update({ where: { id: gen.id }, data: { status: "CANCELED", chargedUsd: 0, completedAt: new Date(), error: "Canceled before processing (refunded)" } });
}
