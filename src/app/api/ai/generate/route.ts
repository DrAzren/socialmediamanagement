import { json, parseBody, route } from "@/lib/api";
import { aiGenerate, aiRequestSchema } from "@/lib/ai/generate";

export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, aiRequestSchema);
  return json(await aiGenerate(user.id, body));
}, { limit: 30 });

export const maxDuration = 120;
