import { json, route } from "@/lib/api";
import { unschedulePost } from "@/lib/publishing/engine";

export const POST = route<{ id: string }>(async (_req, { user, params }) => {
  await unschedulePost(user.id, params.id);
  return json({ ok: true });
});
