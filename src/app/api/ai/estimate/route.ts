import { json, parseBody, route } from "@/lib/api";
import { aiEstimate, aiRequestSchema } from "@/lib/ai/generate";

/** Free – shows the expected cost before any AI call is made. */
export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, aiRequestSchema);
  return json(await aiEstimate(user.id, body));
});
