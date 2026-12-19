import { TZDate } from "@date-fns/tz";
import { format, startOfMonth, subMonths, startOfWeek } from "date-fns";
import { db } from "../db";
import { PLATFORMS } from "../platforms/meta";
import type { Prisma } from "@/generated/prisma/client";

const TZ = "Asia/Kuala_Lumpur";
const METRICS = ["views", "reach", "likes", "comments", "shares", "saves"] as const;
type Metric = (typeof METRICS)[number];

/** Sum that stays NULL when no post reported the metric (unavailable ≠ zero). */
function nsum(values: (number | null | undefined)[]) {
  const avail = values.filter((v): v is number => v !== null && v !== undefined);
  return { value: avail.length ? avail.reduce((a, b) => a + b, 0) : null, available: avail.length, total: values.length };
}

export async function buildAnalytics(userId: string, f: { from?: string | null; to?: string | null; platform?: string | null }) {
  const where: Prisma.PostPlatformWhereInput = { post: { userId }, status: "PUBLISHED", enabled: true };
  if (f.platform) where.platform = f.platform as never;
  if (f.from || f.to) where.publishedAt = { ...(f.from ? { gte: new Date(f.from) } : {}), ...(f.to ? { lte: new Date(f.to) } : {}) };

  const targets = await db.postPlatform.findMany({
    where,
    include: { analytics: { orderBy: { fetchedAt: "desc" }, take: 1 }, post: { select: { id: true, title: true, caption: true, contentType: true } } },
    orderBy: { publishedAt: "desc" },
    take: 2000,
  });

  const history = targets.map((t) => {
    const a = t.analytics[0] && !t.analytics[0].error ? t.analytics[0] : null;
    const m = (k: Metric) => (a ? (a[k] as number | null) : null);
    const engParts = [m("likes"), m("comments"), m("shares"), m("saves")];
    const engagement = engParts.some((x) => x !== null) ? engParts.reduce<number>((s, x) => s + (x ?? 0), 0) : null;
    return {
      id: t.id,
      postId: t.post.id,
      platform: t.platform,
      contentType: t.post.contentType,
      title: t.post.title || t.post.caption.slice(0, 80) || "Untitled",
      url: t.publishedUrl,
      publishedAt: t.publishedAt?.toISOString() ?? null,
      publishedAtLocal: t.publishedAt ? format(new TZDate(t.publishedAt.getTime(), TZ), "yyyy-MM-dd HH:mm") : null,
      manual: Boolean(t.manualCompletedAt),
      views: m("views"),
      reach: m("reach"),
      likes: m("likes"),
      comments: m("comments"),
      shares: m("shares"),
      saves: m("saves"),
      engagement,
      fetchedAt: t.analytics[0]?.fetchedAt.toISOString() ?? null,
      metricsError: t.analytics[0]?.error ?? (t.analytics.length ? null : "Not synced yet"),
    };
  });

  const byPlatform = PLATFORMS.map((p) => {
    const rows = history.filter((h) => h.platform === p);
    return {
      platform: p,
      posts: rows.length,
      ...Object.fromEntries(METRICS.map((k) => [k, nsum(rows.map((r) => r[k]))])),
      engagement: nsum(rows.map((r) => r.engagement)),
    };
  });

  // Posting frequency: published targets per week (last 12 weeks)
  const now = new TZDate(Date.now(), TZ);
  const weeks = Array.from({ length: 12 }, (_, i) => startOfWeek(new TZDate(now.getTime() - (11 - i) * 7 * 86400000, TZ), { weekStartsOn: 1 }));
  const frequency = weeks.map((w) => {
    const key = format(w, "yyyy-MM-dd");
    const next = w.getTime() + 7 * 86400000;
    const row: Record<string, string | number> = { week: key, label: format(w, "d MMM") };
    for (const h of history) {
      if (!h.publishedAt) continue;
      const t = new Date(h.publishedAt).getTime();
      if (t >= w.getTime() && t < next) row[h.platform] = Number(row[h.platform] ?? 0) + 1;
    }
    return row;
  });

  // Monthly comparison (last 6 months)
  const monthly = Array.from({ length: 6 }, (_, i) => {
    const m = startOfMonth(subMonths(now, 5 - i));
    const end = startOfMonth(subMonths(now, 4 - i)).getTime();
    const rows = history.filter((h) => h.publishedAt && new Date(h.publishedAt).getTime() >= m.getTime() && new Date(h.publishedAt).getTime() < end);
    return { month: format(m, "yyyy-MM"), label: format(m, "MMM yyyy"), posts: rows.length, views: nsum(rows.map((r) => r.views)).value, engagement: nsum(rows.map((r) => r.engagement)).value };
  });

  const best = history.filter((h) => h.engagement !== null || h.views !== null).sort((a, b) => (b.engagement ?? 0) - (a.engagement ?? 0) || (b.views ?? 0) - (a.views ?? 0)).slice(0, 10);

  return {
    totals: { posts: history.length, ...Object.fromEntries(METRICS.map((k) => [k, nsum(history.map((h) => h[k]))])), engagement: nsum(history.map((h) => h.engagement)) },
    byPlatform,
    frequency,
    monthly,
    best,
    history,
  };
}
