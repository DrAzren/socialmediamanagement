import { route } from "@/lib/api";
import { buildAnalytics } from "@/lib/analytics/report";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "N/A" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV export – unavailable metrics are written as N/A, never as 0. */
export const GET = route(async (req, { user }) => {
  const sp = req.nextUrl.searchParams;
  const data = await buildAnalytics(user.id, { from: sp.get("from"), to: sp.get("to"), platform: sp.get("platform") });
  const header = ["published_at_myt", "platform", "title", "url", "views", "reach", "likes", "comments", "shares", "saves", "engagement", "metrics_fetched_at"];
  const rows = data.history.map((h) => [h.publishedAtLocal, h.platform, h.title, h.url, h.views, h.reach, h.likes, h.comments, h.shares, h.saves, h.engagement, h.fetchedAt]);
  const csv = [header, ...rows].map((r) => r.map(cell).join(",")).join("\n");
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="azren-analytics-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
});
