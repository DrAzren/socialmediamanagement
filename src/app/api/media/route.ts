import { db } from "@/lib/db";
import { json, route } from "@/lib/api";
import { serializeAsset } from "@/lib/media/service";
import type { Prisma } from "@/generated/prisma/client";

export const GET = route(async (req, { user }) => {
  const sp = req.nextUrl.searchParams;
  const where: Prisma.MediaAssetWhereInput = { userId: user.id };
  const type = sp.get("type");
  const category = sp.get("category");
  const source = sp.get("source");
  const tag = sp.get("tag");
  const q = sp.get("q")?.trim();
  if (type === "IMAGE" || type === "VIDEO") where.type = type;
  if (category) where.category = category as never;
  if (source) where.source = source as never;
  if (tag) where.tags = { has: tag.toLowerCase() };
  if (q) where.OR = [{ name: { contains: q, mode: "insensitive" } }, { tags: { has: q.toLowerCase() } }];
  const sort = sp.get("sort") ?? "newest";
  const orderBy: Prisma.MediaAssetOrderByWithRelationInput =
    sort === "oldest" ? { createdAt: "asc" } : sort === "name" ? { name: "asc" } : sort === "size" ? { sizeBytes: "desc" } : { createdAt: "desc" };
  const take = Math.min(200, Number(sp.get("take") ?? 120));
  const [items, total, tags] = await Promise.all([
    db.mediaAsset.findMany({ where, orderBy, take, include: { _count: { select: { postMedia: true } } } }),
    db.mediaAsset.count({ where }),
    db.$queryRaw<{ tag: string; n: number }[]>`SELECT unnest(tags) AS tag, COUNT(*)::int AS n FROM "MediaAsset" WHERE "userId" = ${user.id} GROUP BY 1 ORDER BY 2 DESC LIMIT 40`,
  ]);
  return json({ items: items.map((a) => ({ ...serializeAsset(a), usedIn: a._count.postMedia })), total, tags });
});
