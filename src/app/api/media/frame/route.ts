import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { extractFrame, hasFfmpeg } from "@/lib/media/probe";
import { serializeAsset, storeBufferAsset } from "@/lib/media/service";
import { storage } from "@/lib/storage";

const schema = z.object({ assetId: z.string(), atSec: z.number().min(0).max(12 * 3600) });

/** Server-side frame extraction with ffmpeg (exact frame, full resolution). */
export const POST = route(async (req, { user }) => {
  const { assetId, atSec } = await parseBody(req, schema);
  if (!(await hasFfmpeg())) throw new HttpError(501, "ffmpeg is not installed on the server – use in-browser frame capture.");
  const asset = await db.mediaAsset.findFirst({ where: { id: assetId, userId: user.id, type: "VIDEO" } });
  if (!asset) throw new HttpError(404, "Video not found");
  const local = await storage().toLocalFile(asset.storageKey);
  try {
    const frame = await extractFrame(local.path, atSec);
    if (!frame) throw new HttpError(500, "Could not extract a frame at that time");
    const created = await storeBufferAsset(user.id, frame, {
      prefix: "frames",
      mimeType: "image/jpeg",
      name: `${asset.name} – frame ${atSec.toFixed(1)}s`,
      category: "THUMBNAILS",
      source: "FRAME_EXTRACT",
      tags: ["frame"],
      meta: { sourceAssetId: asset.id, atSec },
    });
    return json(serializeAsset(created));
  } finally {
    await local.cleanup();
  }
});
