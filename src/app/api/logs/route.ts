import { db } from "@/lib/db";
import { json, route } from "@/lib/api";

export const GET = route(async (req, { user }) => {
  const level = req.nextUrl.searchParams.get("level");
  const items = await db.publishingLog.findMany({
    where: { post: { userId: user.id }, ...(level ? { level: level as never } : {}) },
    orderBy: { createdAt: "desc" },
    take: 150,
    include: { post: { select: { id: true, title: true, caption: true } } },
  });
  const jobs = await db.scheduledJob.groupBy({ by: ["status", "type"], _count: true, where: { createdAt: { gte: new Date(Date.now() - 7 * 86400000) } } });
  return json({ items, jobs });
});
