import { z } from "zod";
import { json, parseBody, route } from "@/lib/api";
import { estimateGeneration } from "@/lib/higgsfield/service";

const schema = z.object({ modelId: z.string(), prompt: z.string().max(5000).default(""), params: z.record(z.string(), z.unknown()).default({}), sourceAssetId: z.string().optional() });

/** Calls Higgsfield's /estimate endpoint – no credits are spent. */
export const POST = route(async (req, { user }) => {
  const b = await parseBody(req, schema);
  return json(await estimateGeneration(user.id, b.modelId, b.prompt, b.params, b.sourceAssetId));
}, { limit: 60 });
