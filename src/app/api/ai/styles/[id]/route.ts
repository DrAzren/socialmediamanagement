import { db } from "@/lib/db";
import { HttpError, json, route } from "@/lib/api";

export const DELETE = route<{ id: string }>(async (_req, { user, params }) => {
  const r = await db.writingStyle.deleteMany({ where: { id: params.id, userId: user.id } });
  if (!r.count) throw new HttpError(404, "Style not found");
  return json({ ok: true });
});
