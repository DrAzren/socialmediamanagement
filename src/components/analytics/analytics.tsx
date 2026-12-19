"use client";
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from "recharts";
import { BarChart3, Download, ExternalLink, Eye, Heart, Info, MessageCircle, RefreshCw, Share2, Trophy, Users } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import { cn, fmtMetric } from "@/lib/client/cn";
import { CHART_COLOR, PLATFORMS, PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/input";
import { Callout, EmptyState, SegTabs, Skeleton, Tip } from "@/components/ui/misc";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { ChartTooltip } from "@/components/charts/chart-tooltip";

type Agg = { value: number | null; available: number; total: number };
type Row = { id: string; postId: string; platform: PlatformId; contentType: string; title: string; url: string | null; publishedAt: string | null; publishedAtLocal: string | null; manual: boolean; views: number | null; reach: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null; engagement: number | null; fetchedAt: string | null; metricsError: string | null };
type Data = {
  totals: { posts: number } & Record<"views" | "reach" | "likes" | "comments" | "shares" | "saves" | "engagement", Agg>;
  byPlatform: ({ platform: PlatformId; posts: number } & Record<"views" | "reach" | "likes" | "comments" | "shares" | "saves" | "engagement", Agg>)[];
  frequency: Record<string, string | number>[];
  monthly: { month: string; label: string; posts: number; views: number | null; engagement: number | null }[];
  best: Row[];
  history: Row[];
};
const axis = { stroke: "rgba(154,163,199,0.5)", fontSize: 11, tickLine: false, axisLine: false } as const;
const RANGES = [{ value: "30", label: "30D" }, { value: "90", label: "90D" }, { value: "365", label: "1Y" }, { value: "all", label: "All" }] as const;

export function Analytics() {
  const qc = useQueryClient();
  const [range, setRange] = React.useState<(typeof RANGES)[number]["value"]>("90");
  const [platform, setPlatform] = React.useState<string>("");
  const [q, setQ] = React.useState("");
  const qs = React.useMemo(() => {
    const p = new URLSearchParams();
    if (range !== "all") p.set("from", new Date((Math.floor(Date.now() / 86400000) - Number(range)) * 86400000).toISOString()); // day-rounded: stable between SSR and hydration
    if (platform) p.set("platform", platform);
    return p.toString();
  }, [range, platform]);
  const { data, isLoading } = useQuery({ queryKey: ["analytics", qs], queryFn: () => api<Data>(`/api/analytics?${qs}`), placeholderData: (p) => p });
  const sync = useMutation({
    mutationFn: () => api<{ synced: number }>("/api/analytics/sync", { method: "POST" }),
    onSuccess: (r) => { toast.success(r.synced ? `Fetched metrics for ${r.synced} posts` : "Nothing to sync", { description: r.synced ? undefined : "Metrics are fetched only for posts published through the APIs." }); qc.invalidateQueries({ queryKey: ["analytics"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const rows = (data?.history ?? []).filter((h) => !q || h.title.toLowerCase().includes(q.toLowerCase()));
  const active = data?.byPlatform.filter((p) => p.posts > 0) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <SegTabs value={range} onChange={setRange} items={RANGES.map((r) => ({ value: r.value, label: r.label }))} layoutId="an-range" />
        <Select value={platform} onChange={(e) => setPlatform(e.target.value)} className="h-9 w-48">
          <option value="">All platforms</option>
          {PLATFORMS.map((p) => <option key={p} value={p}>{PLATFORM_META[p].name}</option>)}
        </Select>
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" size="sm" loading={sync.isPending} onClick={() => sync.mutate()}><RefreshCw /> Sync metrics</Button>
          <Button asChild variant="outline" size="sm"><a href={`/api/analytics/export?${qs}`} download><Download /> Export CSV</a></Button>
        </div>
      </div>

      <Callout tone="info" icon={<Info />}>
        <b>—</b> means the platform did not provide that metric (not connected, no permission, manual post, or not supported). It is never counted as 0. Facebook personal-profile posts are published manually, so no metrics are available for them.
      </Callout>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi icon={<BarChart3 />} label="Published" value={data?.totals.posts ?? null} loading={isLoading} />
        <Kpi icon={<Eye />} label="Views" agg={data?.totals.views} loading={isLoading} />
        <Kpi icon={<Users />} label="Reach" agg={data?.totals.reach} loading={isLoading} />
        <Kpi icon={<Heart />} label="Likes" agg={data?.totals.likes} loading={isLoading} />
        <Kpi icon={<MessageCircle />} label="Comments" agg={data?.totals.comments} loading={isLoading} />
        <Kpi icon={<Share2 />} label="Shares" agg={data?.totals.shares} loading={isLoading} />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Posting frequency" description="Published posts per week, last 12 weeks (MYT)" />
          <CardBody>
            <div className="h-64">
              {isLoading ? <Skeleton className="h-full" /> : (
                <ResponsiveContainer>
                  <BarChart data={data?.frequency}>
                    <CartesianGrid vertical={false} stroke="rgba(148,163,255,0.07)" />
                    <XAxis dataKey="label" {...axis} />
                    <YAxis allowDecimals={false} width={28} {...axis} />
                    <Tooltip cursor={{ fill: "rgba(148,163,255,0.05)" }} content={<ChartTooltip nameFormatter={(n) => PLATFORM_META[n as PlatformId]?.name ?? n} />} />
                    {PLATFORMS.map((p, i) => <Bar key={p} dataKey={p} stackId="a" fill={CHART_COLOR[p]} radius={i === PLATFORMS.length - 1 ? [5, 5, 0, 0] : 0} animationDuration={800} />)}
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Monthly comparison" description="Posts vs. reported views and engagement" />
          <CardBody>
            <div className="h-64">
              {isLoading ? <Skeleton className="h-full" /> : (
                <ResponsiveContainer>
                  <ComposedChart data={data?.monthly}>
                    <CartesianGrid vertical={false} stroke="rgba(148,163,255,0.07)" />
                    <XAxis dataKey="label" {...axis} />
                    <YAxis yAxisId="l" allowDecimals={false} width={28} {...axis} />
                    <YAxis yAxisId="r" orientation="right" width={44} {...axis} tickFormatter={(v) => fmtMetric(v)} />
                    <Tooltip content={<ChartTooltip />} />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar yAxisId="l" dataKey="posts" name="Posts" fill="#8b5cf6" radius={[5, 5, 0, 0]} animationDuration={800} />
                    <Line yAxisId="r" dataKey="views" name="Views" stroke="#22d3ee" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
                    <Line yAxisId="r" dataKey="engagement" name="Engagement" stroke="#f472b6" strokeWidth={2} dot={{ r: 3 }} connectNulls={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Platform performance" description="Totals across published posts. The small figure shows how many posts reported each metric." />
        <CardBody className="overflow-x-auto">
          {active.length === 0 && !isLoading ? <EmptyState icon={<BarChart3 />} title="No published posts in this range" description="Once posts are published, their per-platform totals appear here." /> : (
            <table className="w-full min-w-[720px] text-sm">
              <thead className="text-left text-xs text-muted"><tr>{["Platform", "Posts", "Views", "Reach", "Likes", "Comments", "Shares", "Saves", "Engagement"].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {active.map((p, i) => (
                  <motion.tr key={p.platform} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="border-t border-border">
                    <td className="px-2 py-2.5"><span className="flex items-center gap-2"><PlatformIcon platform={p.platform} size="sm" />{PLATFORM_META[p.platform].name}</span></td>
                    <td className="px-2 font-mono">{p.posts}</td>
                    {(["views", "reach", "likes", "comments", "shares", "saves", "engagement"] as const).map((k) => <td key={k} className="px-2"><AggCell a={p[k]} /></td>)}
                  </motion.tr>
                ))}
              </tbody>
            </table>
          )}
        </CardBody>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1fr_1.6fr]">
        <Card>
          <CardHeader icon={<Trophy />} title="Best performing" description="Ranked by reported engagement, then views" />
          <CardBody className="space-y-2">
            {!data?.best.length && <div className="py-6 text-center text-sm text-muted">No posts have reported metrics yet. Use “Sync metrics” after publishing.</div>}
            {data?.best.map((b, i) => (
              <div key={b.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface/50 p-2.5">
                <span className={cn("grid size-7 place-items-center rounded-lg font-mono text-xs", i === 0 ? "bg-amber-400/20 text-amber-200" : "bg-surface-2 text-muted")}>{i + 1}</span>
                <PlatformIcon platform={b.platform} size="sm" />
                <Link href={`/posts/${b.postId}`} className="min-w-0 flex-1 truncate text-sm hover:text-accent">{b.title}</Link>
                <span className="text-right font-mono text-xs"><span className="block">{fmtMetric(b.engagement)} eng.</span><span className="text-muted">{fmtMetric(b.views)} views</span></span>
              </div>
            ))}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Published content history" action={<Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="h-8 w-44" />} />
          <CardBody className="max-h-[520px] overflow-auto">
            {!rows.length ? <div className="py-6 text-center text-sm text-muted">No published content.</div> : (
              <table className="w-full min-w-[640px] text-sm">
                <thead className="sticky top-0 bg-surface text-left text-xs text-muted"><tr>{["", "Post", "Published (MYT)", "Views", "Likes", "Comments", "Eng.", ""].map((h, i) => <th key={i} className="px-2 py-2 font-medium">{h}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-t border-border">
                      <td className="px-2 py-2"><PlatformIcon platform={r.platform} size="xs" /></td>
                      <td className="max-w-[220px] px-2"><Link href={`/posts/${r.postId}`} className="line-clamp-1 hover:text-accent">{r.title}</Link>
                        {r.metricsError && <Tip content={r.metricsError}><span className="text-[11px] text-subtle">{r.manual ? "Manual post · no API metrics" : "Metrics unavailable"}</span></Tip>}
                      </td>
                      <td className="whitespace-nowrap px-2 font-mono text-xs text-muted">{r.publishedAtLocal ?? "—"}</td>
                      <td className="px-2 font-mono">{fmtMetric(r.views)}</td>
                      <td className="px-2 font-mono">{fmtMetric(r.likes)}</td>
                      <td className="px-2 font-mono">{fmtMetric(r.comments)}</td>
                      <td className="px-2 font-mono">{fmtMetric(r.engagement)}</td>
                      <td className="px-2">{r.url && <a href={r.url} target="_blank" rel="noreferrer" className="text-muted hover:text-fg"><ExternalLink className="size-3.5" /></a>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function AggCell({ a }: { a: Agg }) {
  return (
    <span className="font-mono">
      {fmtMetric(a.value)}
      {a.total > 0 && a.available < a.total && <span className="ml-1 text-[10px] text-subtle">{a.available}/{a.total}</span>}
    </span>
  );
}

function Kpi({ icon, label, value, agg, loading }: { icon: React.ReactNode; label: string; value?: number | null; agg?: Agg; loading?: boolean }) {
  const v = agg ? agg.value : value ?? null;
  return (
    <motion.div whileHover={{ y: -2 }} className="card p-4">
      <div className="flex items-center gap-2 text-xs text-muted [&_svg]:size-4">{icon}{label}</div>
      {loading ? <Skeleton className="mt-2 h-7 w-16" /> : <div className="mt-1.5 font-display text-2xl font-semibold tabular-nums">{fmtMetric(v)}</div>}
      {agg && agg.total > 0 && <div className="text-[11px] text-subtle">{agg.available ? `reported by ${agg.available} of ${agg.total} posts` : "not reported by any post"}</div>}
    </motion.div>
  );
}
