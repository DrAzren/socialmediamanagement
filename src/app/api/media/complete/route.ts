import { z } from "zod";
import { json, parseBody, route } from "@/lib/api";
import { registerAsset, serializeAsset } from "@/lib/media/service";

const schema = z.object({
  key: z.string().min(5).max(300),
  name: z.string().min(1).max(200),
  originalName: z.string().max(255).optional(),
  mimeType: z.string().max(100),
  category: z.enum(["VIDEOS", "IMAGES", "POSTERS", "THUMBNAILS", "REELS", "EDUCATIONAL", "PERSONAL_BRANDING", "MENTAL_HEALTH"]).optional(),
  source: z.enum(["UPLOAD", "THUMBNAIL_STUDIO", "FRAME_EXTRACT"]).optional(),
  tags: z.array(z.string().max(40)).max(30).optional(),
  clientMeta: z.object({ width: z.number().optional(), height: z.number().optional(), durationSec: z.number().optional() }).optional(),
  posterDataUrl: z.string().max(3_000_000).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});

export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, schema);
  const asset = await registerAsset(user.id, body);
  return json(serializeAsset(asset));
});
