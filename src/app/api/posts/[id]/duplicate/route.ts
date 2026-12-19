import { json, route } from "@/lib/api";
import { duplicatePost, serializePost } from "@/lib/posts";

export const POST = route<{ id: string }>(async (_req, { user, params }) => {
  return json(serializePost(await duplicatePost(user.id, params.id)), { status: 201 });
});
