import { z } from "zod";
import { json, parseBody, route } from "@/lib/api";
import { submitGeneration } from "@/lib/higgsfield/service";

const schema = z.object({
  modelId: z.string(),
  prompt: z.string().min(1).max(5000),
  params: z.record(z.string(), z.unknown()).default({}),
  sourceAssetId: z.string().optional(),
  confirmedUsd: z.number().nonnegative(),
  category: z.enum(["VIDEOS", "IMAGES", "POSTERS", "THUMBNAILS", "REELS", "EDUCATIONAL", "PERSONAL_BRANDING", "MENTAL_HEALTH"]).default("IMAGES"),
});

/** Spends Higgsfield credits – only called after the user confirms the quoted price. */
export const POST = route(async (req, { user }) => {
  const b = await parseBody(req, schema);
  const gen = await submitGeneration(user.id, b);
  return json({ ...gen, estimatedCostUsd: Number(gen.estimatedCostUsd ?? 0) }, { status: 201 });
}, { limit: 20 });
