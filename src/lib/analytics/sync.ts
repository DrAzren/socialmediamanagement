import { db } from "../db";
import { adapterFor } from "../platforms/adapters";
import type { PlatformId } from "../platforms/meta";
import { getAccessToken } from "../publishing/tokens";

/** Fetch metrics for one published target. Unavailable metrics are stored as NULL – never as 0. */
export async function syncPostPlatformMetrics(postPlatformId: string) {
  const pp = await db.postPlatform.findUnique({ where: { id: postPlatformId }, include: { account: true } });
  if (!pp || pp.status !== "PUBLISHED" || !pp.externalPostId) return null;
  const adapter = adapterFor(pp.platform as PlatformId);
  if (!adapter.metrics || !pp.account) {
    return db.analytics.create({
      data: { postPlatformId, error: pp.account ? "This platform exposes no metrics API" : "Published manually – metrics unavailable" },
    });
  }
  try {
    const token = await getAccessToken(pp.account.id);
    const m = await adapter.metrics({
      accessToken: token,
      externalId: pp.account.externalId,
      postId: pp.externalPostId,
      account: { id: pp.account.id, externalId: pp.account.externalId, accountType: pp.account.accountType },
    });
    return db.analytics.create({
      data: {
        postPlatformId,
        views: m.views ?? null,
        impressions: m.impressions ?? null,
        reach: m.reach ?? null,
        likes: m.likes ?? null,
        comments: m.comments ?? null,
        shares: m.shares ?? null,
        saves: m.saves ?? null,
        clicks: m.clicks ?? null,
        watchTimeSec: m.watchTimeSec ?? null,
        raw: m.raw ? JSON.parse(JSON.stringify(m.raw)) : undefined,
      },
    });
  } catch (err) {
    return db.analytics.create({ data: { postPlatformId, error: (err instanceof Error ? err.message : String(err)).slice(0, 1000) } });
  }
}

/** Refresh metrics for posts published in the last 60 days whose latest snapshot is older than 6h. */
export async function syncRecentAnalytics(limit = 40) {
  const since = new Date(Date.now() - 60 * 86400 * 1000);
  const stale = new Date(Date.now() - 6 * 3600 * 1000);
  const targets = await db.postPlatform.findMany({
    where: { status: "PUBLISHED", externalPostId: { not: null }, publishedAt: { gte: since }, accountId: { not: null } },
    include: { analytics: { orderBy: { fetchedAt: "desc" }, take: 1 } },
    take: 500,
  });
  const due = targets.filter((t) => !t.analytics[0] || t.analytics[0].fetchedAt < stale).slice(0, limit);
  for (const t of due) await syncPostPlatformMetrics(t.id);
  return { synced: due.length };
}
