import { db } from "@/lib/db";
import { json, route } from "@/lib/api";
import { postInclude, serializePost } from "@/lib/posts";
import type { Prisma } from "@/generated/prisma/client";
import { TZDate } from "@date-fns/tz";
import { format, subDays, startOfMonth, subMonths, startOfDay } from "date-fns";

const TZ = "Asia/Kuala_Lumpur";

export const GET = route(async (req, { user }) => {
  const sp = req.nextUrl.searchParams;
  const platform = sp.get("platform");
  const contentType = sp.get("contentType");
  const status = sp.get("status");
  const from = sp.get("from") ? new Date(sp.get("from")!) : null;
  const to = sp.get("to") ? new Date(sp.get("to")!) : null;

  const base: Prisma.PostWhereInput = { userId: user.id };
  if (platform) base.platforms = { some: { platform: platform as never, enabled: true } };
  if (contentType) base.contentType = contentType as never;
  if (status) base.status = status as never;
  if (from || to) {
    const range = { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) };
    base.OR = [{ scheduledAt: range }, { publishedAt: range }, { AND: [{ scheduledAt: null }, { publishedAt: null }, { createdAt: range }] }];
  }
  const count = (extra: Prisma.PostWhereInput) => db.post.count({ where: { AND: [base, extra] } });

  const [published, scheduled, drafts, failed, manual, partial, accounts, upcoming, activity] = await Promise.all([
    count({ status: "PUBLISHED" }),
    count({ status: "SCHEDULED" }),
    count({ status: "DRAFT" }),
    count({ status: "FAILED" }),
    count({ status: "REQUIRES_MANUAL_ACTION" }),
    count({ status: "PARTIALLY_PUBLISHED" }),
    db.socialAccount.groupBy({ by: ["status"], where: { userId: user.id }, _count: true }),
    db.post.findMany({ where: { AND: [base, { status: { in: ["SCHEDULED", "PUBLISHING"] }, scheduledAt: { gte: subDays(new Date(), 1) } }] }, include: postInclude, orderBy: { scheduledAt: "asc" }, take: 8 }),
    db.publishingLog.findMany({ where: { post: { userId: user.id } }, orderBy: { createdAt: "desc" }, take: 14, include: { post: { select: { id: true, title: true, caption: true } } } }),
  ]);

  // Weekly overview – last 7 Malaysia days, published vs scheduled targets
  const now = new TZDate(Date.now(), TZ);
  const weekStart = startOfDay(subDays(now, 6));
  const weekTargets = await db.postPlatform.findMany({
    where: {
      post: { AND: [base] },
      enabled: true,
      OR: [{ publishedAt: { gte: weekStart } }, { status: { in: ["SCHEDULED", "FAILED"] }, post: { scheduledAt: { gte: weekStart, lte: new Date(now.getTime() + 7 * 86400000) } } }],
    },
    select: { status: true, publishedAt: true, platform: true, post: { select: { scheduledAt: true } } },
  });
  const days = Array.from({ length: 7 }, (_, i) => format(subDays(now, 6 - i), "yyyy-MM-dd"));
  const weekly = days.map((d) => {
    const label = format(new TZDate(`${d}T12:00:00`, TZ), "EEE");
    const row = { day: d, label, published: 0, scheduled: 0, failed: 0 };
    for (const t of weekTargets) {
      const when = t.publishedAt ?? t.post.scheduledAt;
      if (!when || format(new TZDate(when.getTime(), TZ), "yyyy-MM-dd") !== d) continue;
      if (t.status === "PUBLISHED") row.published++;
      else if (t.status === "FAILED") row.failed++;
      else if (t.status === "SCHEDULED") row.scheduled++;
    }
    return row;
  });

  // Monthly – published targets per platform for 6 months
  const monthStart = startOfMonth(subMonths(now, 5));
  const monthTargets = await db.postPlatform.findMany({
    where: { status: "PUBLISHED", publishedAt: { gte: monthStart }, post: { AND: [base] } },
    select: { platform: true, publishedAt: true },
  });
  const months = Array.from({ length: 6 }, (_, i) => format(subMonths(now, 5 - i), "yyyy-MM"));
  const monthly = months.map((m) => {
    const row: Record<string, string | number> = { month: m, label: format(new TZDate(`${m}-15T12:00:00`, TZ), "MMM") };
    for (const t of monthTargets) if (t.publishedAt && format(new TZDate(t.publishedAt.getTime(), TZ), "yyyy-MM") === m) row[t.platform] = Number(row[t.platform] ?? 0) + 1;
    return row;
  });

  // Content performance – latest snapshot per published target
  const perf = await db.postPlatform.findMany({
    where: { status: "PUBLISHED", post: { AND: [base] } },
    include: { analytics: { where: { error: null }, orderBy: { fetchedAt: "desc" }, take: 1 }, post: { select: { id: true, title: true, caption: true } } },
    orderBy: { publishedAt: "desc" },
    take: 200,
  });
  const performance = perf
    .filter((p) => p.analytics[0])
    .map((p) => {
      const a = p.analytics[0];
      const parts = [a.likes, a.comments, a.shares, a.saves];
      const available = parts.some((x) => x !== null);
      return {
        postId: p.post.id,
        title: p.post.title || p.post.caption.slice(0, 60) || "Untitled",
        platform: p.platform,
        url: p.publishedUrl,
        views: a.views,
        engagement: available ? parts.reduce<number>((s, x) => s + (x ?? 0), 0) : null,
      };
    })
    .sort((a, b) => (b.engagement ?? -1) - (a.engagement ?? -1))
    .slice(0, 6);

  const acc = Object.fromEntries(accounts.map((a) => [a.status, a._count]));
  return json({
    totals: { published, scheduled, drafts, failed, manual, partial },
    accounts: { connected: acc.CONNECTED ?? 0, expired: acc.EXPIRED ?? 0, error: acc.ERROR ?? 0 },
    upcoming: upcoming.map(serializePost),
    activity: activity.map((l) => ({ id: l.id, level: l.level, event: l.event, message: l.message, platform: l.platform, createdAt: l.createdAt.toISOString(), post: l.post ? { id: l.post.id, title: l.post.title || l.post.caption.slice(0, 50) } : null })),
    weekly,
    monthly,
    performance,
  });
});
