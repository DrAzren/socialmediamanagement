import { db } from "@/lib/db";
import { json, parseBody, route } from "@/lib/api";
import { createPost, postInclude, postInputSchema, serializePost } from "@/lib/posts";
import type { Prisma } from "@/generated/prisma/client";

export const GET = route(async (req, { user }) => {
  const sp = req.nextUrl.searchParams;
  const view = sp.get("view") ?? "all";
  const status = sp.getAll("status");
  const platform = sp.get("platform");
  const contentType = sp.get("contentType");
  const q = sp.get("q")?.trim();
  const from = sp.get("from");
  const to = sp.get("to");
  const where: Prisma.PostWhereInput = { userId: user.id };
  if (view === "drafts") where.status = "DRAFT";
  else if (view === "published") where.status = { in: ["PUBLISHED", "PARTIALLY_PUBLISHED"] };
  else if (view === "scheduled") where.status = "SCHEDULED";
  else if (view === "attention") where.status = { in: ["FAILED", "REQUIRES_MANUAL_ACTION", "PARTIALLY_PUBLISHED"] };
  if (status.length) where.status = { in: status as Prisma.EnumPostStatusFilter["in"] };
  if (platform) where.platforms = { some: { platform: platform as never, enabled: true } };
  if (contentType) where.contentType = contentType as never;
  if (q) where.OR = [{ title: { contains: q, mode: "insensitive" } }, { caption: { contains: q, mode: "insensitive" } }];
  if (from || to) {
    const range = { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) };
    where.AND = [{ OR: [{ scheduledAt: range }, { publishedAt: range }, { AND: [{ scheduledAt: null }, { createdAt: range }] }] }];
  }
  const orderBy: Prisma.PostOrderByWithRelationInput[] =
    view === "published" ? [{ publishedAt: "desc" }, { updatedAt: "desc" }] : view === "scheduled" ? [{ scheduledAt: "asc" }] : [{ updatedAt: "desc" }];
  const take = Math.min(100, Number(sp.get("take") ?? 60));
  const skip = Number(sp.get("skip") ?? 0);
  const [items, total] = await Promise.all([db.post.findMany({ where, include: postInclude, orderBy, take, skip }), db.post.count({ where })]);
  return json({ items: items.map(serializePost), total });
});

export const POST = route(async (req, { user }) => {
  const input = await parseBody(req, postInputSchema);
  const post = await createPost(user.id, input);
  return json(serializePost(post), { status: 201 });
});
