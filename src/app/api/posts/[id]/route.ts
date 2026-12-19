import { db } from "@/lib/db";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { postInclude, postInputSchema, serializePost, updatePost } from "@/lib/posts";
import { validatePost } from "@/lib/publishing/engine";

export const GET = route<{ id: string }>(async (_req, { user, params }) => {
  const post = await db.post.findFirst({ where: { id: params.id, userId: user.id }, include: postInclude });
  if (!post) throw new HttpError(404, "Post not found");
  const logs = await db.publishingLog.findMany({ where: { postId: post.id }, orderBy: { createdAt: "desc" }, take: 100 });
  return json({ ...serializePost(post), issues: validatePost(post), logs });
});

export const PATCH = route<{ id: string }>(async (req, { user, params }) => {
  const input = await parseBody(req, postInputSchema);
  return json(serializePost(await updatePost(user.id, params.id, input)));
});

export const DELETE = route<{ id: string }>(async (_req, { user, params }) => {
  const post = await db.post.findFirst({ where: { id: params.id, userId: user.id }, include: { platforms: true } });
  if (!post) throw new HttpError(404, "Post not found");
  if (post.platforms.some((p) => p.status === "PUBLISHING" || p.status === "PROCESSING")) {
    throw new HttpError(409, "This post is being published right now – wait until it finishes.");
  }
  // Deleting here never deletes anything already live on a platform.
  await db.post.delete({ where: { id: post.id } });
  return json({ ok: true, note: post.platforms.some((p) => p.status === "PUBLISHED") ? "Removed from AZREN. Live posts on the platforms were not deleted." : undefined });
});
