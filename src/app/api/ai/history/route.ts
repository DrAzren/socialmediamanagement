import { db } from "@/lib/db";
import { json, route } from "@/lib/api";

export const GET = route(async (_req, { user }) => {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const [items, month] = await Promise.all([
    db.aIContentGeneration.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 40 }),
    db.aIContentGeneration.aggregate({ where: { userId: user.id, createdAt: { gte: start } }, _sum: { costUsd: true }, _count: true }),
  ]);
  return json({
    items: items.map((i) => ({ ...i, costUsd: Number(i.costUsd) })),
    month: { costUsd: Number(month._sum.costUsd ?? 0), count: month._count },
  });
});
