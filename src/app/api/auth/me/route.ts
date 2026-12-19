import { db } from "@/lib/db";
import { json, route } from "@/lib/api";

export const GET = route(async (_req, { user }) => {
  const u = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, email: true, name: true, settings: true } });
  const unread = await db.notification.count({ where: { userId: user.id, readAt: null } });
  return json({ ...u, unread });
});
