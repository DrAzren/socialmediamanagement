import { z } from "zod";
import { json, parseBody, route } from "@/lib/api";
import { markManualComplete } from "@/lib/publishing/engine";

const schema = z.object({ url: z.string().url().max(1000).nullish() });

export const POST = route<{ id: string }>(async (req, { user, params }) => {
  const { url } = await parseBody(req, schema);
  await markManualComplete(user.id, params.id, url ?? null);
  return json({ ok: true });
});
