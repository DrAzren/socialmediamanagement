import { db } from "@/lib/db";
import { HttpError, json, route } from "@/lib/api";
import { postInclude, serializePost } from "@/lib/posts";
import type { Prisma } from "@/generated/prisma/client";

export const GET = route(async (req, { user }) => {
  const sp = req.nextUrl.searchParams;
  const from = new Date(sp.get("from") ?? "");
  const to = new Date(sp.get("to") ?? "");
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new HttpError(400, "from and to are required ISO dates");
  const where: Prisma.PostWhereInput = {
    userId: user.id,
    OR: [{ scheduledAt: { gte: from, lte: to } }, { publishedAt: { gte: from, lte: to } }],
  };
  const platforms = sp.getAll("platform");
  const statuses = sp.getAll("status");
  const contentType = sp.get("contentType");
  if (platforms.length) where.platforms = { some: { platform: { in: platforms as never[] }, enabled: true } };
  if (statuses.length) where.status = { in: statuses as never[] };
  if (contentType) where.contentType = contentType as never;
  const posts = await db.post.findMany({ where, include: postInclude, orderBy: { scheduledAt: "asc" }, take: 500 });
  return json({ items: posts.map(serializePost) });
});
