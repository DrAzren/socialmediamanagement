import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { serializeAsset } from "@/lib/media/service";
import { storage } from "@/lib/storage";

const patch = z.object({
  name: z.string().min(1).max(200).optional(),
  tags: z.array(z.string().max(40)).max(30).optional(),
  category: z.enum(["VIDEOS", "IMAGES", "POSTERS", "THUMBNAILS", "REELS", "EDUCATIONAL", "PERSONAL_BRANDING", "MENTAL_HEALTH"]).optional(),
});

export const PATCH = route<{ id: string }>(async (req, { user, params }) => {
  const body = await parseBody(req, patch);
  const asset = await db.mediaAsset.findFirst({ where: { id: params.id, userId: user.id } });
  if (!asset) throw new HttpError(404, "Not found");
  const updated = await db.mediaAsset.update({
    where: { id: asset.id },
    data: { name: body.name, category: body.category, tags: body.tags?.map((t) => t.trim().toLowerCase()).filter(Boolean) },
  });
  return json(serializeAsset(updated));
});

export const DELETE = route<{ id: string }>(async (_req, { user, params }) => {
  const asset = await db.mediaAsset.findFirst({
    where: { id: params.id, userId: user.id },
    include: { postMedia: { include: { post: { select: { status: true, title: true } } } }, thumbnails: { include: { postPlatforms: { select: { status: true } } } } },
  });
  if (!asset) throw new HttpError(404, "Not found");
  const active = asset.postMedia.filter((pm) => ["SCHEDULED", "PUBLISHING"].includes(pm.post.status));
  const activeThumb = asset.thumbnails.some((t) => t.postPlatforms.some((pp) => ["SCHEDULED", "QUEUED", "PUBLISHING", "PROCESSING"].includes(pp.status)));
  if (active.length || activeThumb) throw new HttpError(409, "This media is used by a scheduled post. Unschedule or edit the post first.");
  await db.mediaAsset.delete({ where: { id: asset.id } });
  await storage().delete(asset.storageKey).catch(() => undefined);
  if (asset.posterKey) await storage().delete(asset.posterKey).catch(() => undefined);
  return json({ ok: true });
});
