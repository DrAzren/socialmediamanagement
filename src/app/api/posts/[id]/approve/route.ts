import { db } from "@/lib/db";
import { HttpError, json, route } from "@/lib/api";
import { plog } from "@/lib/notify";

/** Repurposed variations must be approved by the user before they can be scheduled. */
export const POST = route<{ id: string }>(async (_req, { user, params }) => {
  const post = await db.post.findFirst({ where: { id: params.id, userId: user.id } });
  if (!post) throw new HttpError(404, "Post not found");
  await db.post.update({ where: { id: post.id }, data: { approvedAt: new Date() } });
  await plog({ postId: post.id, event: "approved", message: "Repurposed variation approved" });
  return json({ ok: true });
});
