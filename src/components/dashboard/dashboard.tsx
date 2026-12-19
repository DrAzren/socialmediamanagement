"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity, AlertTriangle, ArrowUpRight, CalendarClock, CheckCircle2, CircleAlert, FileText, Hand, Link2, PenSquare, Sparkles, TrendingUp } from "lucide-react";
import { api } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import type { Post } from "@/lib/client/types";
import { cn, fmtMetric } from "@/lib/client/cn";
import { fmtMY, nowMY, relativeTime } from "@/lib/time";
import { CHART_COLOR, PLATFORMS, PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { AnimatedNumber, EmptyState, SegTabs, Skeleton } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PlatformIcon, PlatformStack } from "@/components/shared/platform-icon";
import { ChartTooltip } from "@/components/charts/chart-tooltip";
import { EMPTY_FILTERS, FilterBar, toQuery, type Filters } from "@/components/shared/filters";

type DashboardData = {
  totals: { published: number; scheduled: number; drafts: number; failed: number; manual: number; partial: number };
  accounts: { connected: number; expired: number; error: number };
  upcoming: Post[];
  activity: { id: string; level: string; event: string; message: string; platform: PlatformId | null; createdAt: string; post: { id: string; title: string } | null }[];
  weekly: { day: string; label: string; published: number; scheduled: number; failed: number }[];
  monthly: Record<string, string | number>[];
  performance: { postId: string; title: string; platform: PlatformId; url: string | null; views: number | null; engagement: number | null }[];
};

type Range = "7d" | "30d" | "90d" | "all" | "custom";
const RANGE_DAYS: Record<string, number> = { "7d": 7, "30d": 30, "90d": 90 };

export function Dashboard() {
  const [filters, setFilters] = React.useState<Filters>(EMPTY_FILTERS);
  const [range, setRange] = React.useState<Range>("all");
  const [custom, setCustom] = React.useState({ from: "", to: "" });

  const dates = React.useMemo(() => {
    if (range === "all") return {};
    if (range === "custom") return { from: custom.from ? new Date(`${custom.from}T00:00:00+08:00`).toISOString() : undefined, to: custom.to ? new Date(`${custom.to}T23:59:59+08:00`).toISOString() : undefined };
    return { from: new Date(Date.now() - RANGE_DAYS[range] * 86400000).toISOString() };
  }, [range, custom]);

  const qs = toQuery({ ...filters, ...dates });
  const { data, isLoading } = useQuery({ queryKey: ["dashboard", qs], queryFn: () => api<DashboardData>(`/api/dashboard${qs}`), refetchInterval: 30_000, placeholderData: (p) => p });

  return (
    <div className="space-y-6">
      <Hero data={data} />

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.25 }} className="flex flex-wrap items-center justify-between gap-3">
        <FilterBar value={filters} onChange={setFilters} />
        <div className="flex flex-wrap items-center gap-2">
          <SegTabs layoutId="dash-range" value={range} onChange={setRange} items={[{ value: "7d", label: "7D" }, { value: "30d", label: "30D" }, { value: "90d", label: "90D" }, { value: "all", label: "All" }, { value: "custom", label: "Custom" }]} />
          {range === "custom" && (
            <div className="flex items-center gap-1.5">
              <Input type="date" aria-label="From" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-9 w-auto text-xs" />
              <span className="text-xs text-subtle">to</span>
              <Input type="date" aria-label="To" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-9 w-auto text-xs" />
            </div>
          )}
        </div>
      </motion.div>

      <KpiGrid data={data} loading={isLoading} />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader icon={<Activity />} title="Weekly publishing overview" description="Platform targets per day over the last 7 days (Malaysia time)" />
          <CardBody className="h-[280px] pt-4">
            {data ? <WeeklyChart data={data.weekly} /> : <Skeleton className="h-full" />}
          </CardBody>
        </Card>
        <UpcomingCard posts={data?.upcoming} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader icon={<TrendingUp />} title="Monthly publishing statistics" description="Published targets per platform, last 6 months" />
          <CardBody className="h-[280px] pt-4">
            {data ? <MonthlyChart data={data.monthly} /> : <Skeleton className="h-full" />}
          </CardBody>
        </Card>
        <ActivityCard items={data?.activity} />
      </div>

      <PerformanceCard items={data?.performance} />
    </div>
  );
}

function greeting() {
  const h = nowMY().getHours();
  return h < 5 ? "Working late" : h < 12 ? "Selamat pagi" : h < 15 ? "Selamat tengah hari" : h < 19 ? "Selamat petang" : "Selamat malam";
}

function Hero({ data }: { data?: DashboardData }) {
  const { data: me } = useMe();
  const [intro, setIntro] = React.useState(false);
  React.useEffect(() => {
    if (!sessionStorage.getItem("azren.intro")) { setIntro(true); sessionStorage.setItem("azren.intro", "1"); }
  }, []);
  const [clock, setClock] = React.useState("");
  React.useEffect(() => {
    const tick = () => setClock(fmtMY(new Date(), "EEEE, d MMMM · h:mm a"));
    tick();
    const t = setInterval(tick, 30_000);
    return () => clearInterval(t);
  }, []);
  const attention = data ? data.totals.failed + data.totals.manual + data.totals.partial + data.accounts.expired + data.accounts.error : 0;
  const name = me?.name?.split(" ")[0] ?? "";

  return (
    <motion.section
      initial={intro ? { opacity: 0, scale: 0.98 } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
      className="noise relative overflow-hidden rounded-[1.4rem] border border-border-strong"
    >
      <div className="absolute inset-0 bg-[radial-gradient(120%_120%_at_0%_0%,rgba(139,92,246,0.38),transparent_50%),radial-gradient(90%_120%_at_100%_100%,rgba(34,211,238,0.22),transparent_55%),linear-gradient(180deg,#0f1328,#0a0d1c)]" />
      {/* cinematic light sweep */}
      <motion.div aria-hidden className="absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-18deg] bg-gradient-to-r from-transparent via-white/[0.07] to-transparent" initial={{ x: "-10%" }} animate={{ x: "420%" }} transition={{ duration: intro ? 2.2 : 0, delay: intro ? 0.5 : 0, ease: "easeInOut" }} />
      <motion.div aria-hidden className="absolute -right-24 -top-24 size-80 rounded-full border border-white/10" animate={{ rotate: 360 }} transition={{ duration: 60, repeat: Infinity, ease: "linear" }}>
        <span className="absolute left-1/2 top-0 size-2 -translate-x-1/2 rounded-full bg-cyan-300 shadow-[0_0_20px_4px_rgba(34,211,238,0.6)]" />
      </motion.div>
      <div className="relative flex flex-wrap items-end justify-between gap-6 p-6 sm:p-8">
        <div className="max-w-2xl">
          <motion.div initial={intro ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="mb-2 flex items-center gap-2 text-xs font-medium text-cyan-200/80">
            <span className="size-1.5 animate-pulse rounded-full bg-cyan-300" /> {clock || " "}
          </motion.div>
          <motion.h1 initial={intro ? { opacity: 0, y: 14, filter: "blur(8px)" } : false} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ delay: 0.25, duration: 0.8 }} className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
            {greeting()}{name ? `, ${name}` : ""}. <span className="text-gradient">Your command center is live.</span>
          </motion.h1>
          <motion.p initial={intro ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ delay: 0.55 }} className="mt-2 text-sm text-muted">
            {data ? (
              <>
                {data.totals.scheduled} scheduled · {data.totals.drafts} drafts · {data.accounts.connected} connected account{data.accounts.connected === 1 ? "" : "s"}
                {attention > 0 && <> · <Link href="/posts?view=attention" className="text-orange-300 underline-offset-2 hover:underline">{attention} need attention</Link></>}
              </>
            ) : "Loading your workspace…"}
          </motion.p>
        </div>
        <motion.div initial={intro ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.65 }} className="flex flex-wrap gap-2">
          <Button asChild variant="primary"><Link href="/create"><PenSquare /> Create post</Link></Button>
          <Button asChild variant="secondary"><Link href="/studio"><Sparkles /> AI studio</Link></Button>
          <Button asChild variant="ghost"><Link href="/calendar"><CalendarClock /> Calendar</Link></Button>
        </motion.div>
      </div>
    </motion.section>
  );
}

function KpiGrid({ data, loading }: { data?: DashboardData; loading: boolean }) {
  const items = [
    { key: "published", label: "Published", value: data?.totals.published, icon: CheckCircle2, tint: "from-emerald-400/25 to-emerald-400/0", text: "text-emerald-300", href: "/posts" },
    { key: "scheduled", label: "Scheduled", value: data?.totals.scheduled, icon: CalendarClock, tint: "from-violet-400/30 to-violet-400/0", text: "text-violet-300", href: "/calendar" },
    { key: "drafts", label: "Drafts", value: data?.totals.drafts, icon: FileText, tint: "from-slate-400/20 to-slate-400/0", text: "text-slate-300", href: "/drafts" },
    { key: "failed", label: "Failed", value: data?.totals.failed, icon: CircleAlert, tint: "from-rose-400/25 to-rose-400/0", text: "text-rose-300", href: "/posts?view=attention" },
    { key: "manual", label: "Manual action", value: data ? data.totals.manual + data.totals.partial : undefined, icon: Hand, tint: "from-orange-400/25 to-orange-400/0", text: "text-orange-300", href: "/posts?view=attention" },
    { key: "accounts", label: "Connected accounts", value: data?.accounts.connected, icon: Link2, tint: "from-cyan-400/25 to-cyan-400/0", text: "text-cyan-300", href: "/accounts", sub: data && data.accounts.expired + data.accounts.error > 0 ? `${data.accounts.expired + data.accounts.error} need reconnect` : undefined },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {items.map((it, i) => {
        const Icon = it.icon;
        return (
          <motion.div key={it.key} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 * i + 0.1, type: "spring", stiffness: 260, damping: 26 }} whileHover={{ y: -3 }}>
            <Link href={it.href} className="group card relative block overflow-hidden p-4 ring-focus">
              <div className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br opacity-60 transition-opacity group-hover:opacity-100", it.tint)} />
              <div className="relative flex items-start justify-between">
                <div className={cn("grid size-8 place-items-center rounded-lg bg-white/[0.06] ring-1 ring-white/10", it.text)}><Icon className="size-4" /></div>
                <ArrowUpRight className="size-4 text-subtle opacity-0 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
              </div>
              <div className="relative mt-4 font-display text-3xl font-semibold tabular-nums tracking-tight">
                {loading || it.value === undefined ? <Skeleton className="h-8 w-14" /> : <AnimatedNumber value={it.value} />}
              </div>
              <div className="relative mt-0.5 text-xs text-muted">{it.label}</div>
              {it.sub && <div className="relative mt-1 flex items-center gap-1 text-[11px] text-amber-300"><AlertTriangle className="size-3" />{it.sub}</div>}
            </Link>
          </motion.div>
        );
      })}
    </div>
  );
}

const axis = { stroke: "rgba(154,163,199,0.5)", fontSize: 11, tickLine: false, axisLine: false } as const;

function WeeklyChart({ data }: { data: DashboardData["weekly"] }) {
  const empty = data.every((d) => d.published + d.scheduled + d.failed === 0);
  return (
    <div className="relative h-full">
      {empty && <div className="absolute inset-0 z-10 grid place-items-center text-sm text-muted">No publishing activity in the last 7 days yet.</div>}
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2}>
          <defs>
            <linearGradient id="gPub" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#34d399" /><stop offset="100%" stopColor="#059669" /></linearGradient>
            <linearGradient id="gSch" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#a78bfa" /><stop offset="100%" stopColor="#7c3aed" /></linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="rgba(148,163,255,0.07)" />
          <XAxis dataKey="label" {...axis} />
          <YAxis allowDecimals={false} width={28} {...axis} />
          <Tooltip cursor={{ fill: "rgba(148,163,255,0.05)" }} content={<ChartTooltip />} />
          <Bar dataKey="published" name="Published" stackId="a" fill="url(#gPub)" radius={[0, 0, 0, 0]} animationDuration={900} />
          <Bar dataKey="scheduled" name="Scheduled" stackId="a" fill="url(#gSch)" animationDuration={900} />
          <Bar dataKey="failed" name="Failed" stackId="a" fill="#fb7185" radius={[6, 6, 0, 0]} animationDuration={900} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function MonthlyChart({ data }: { data: DashboardData["monthly"] }) {
  const present = PLATFORMS.filter((p) => data.some((r) => Number(r[p] ?? 0) > 0));
  const empty = present.length === 0;
  const series = empty ? (["INSTAGRAM"] as PlatformId[]) : present;
  return (
    <div className="relative flex h-full flex-col">
      {empty && <div className="absolute inset-0 z-10 grid place-items-center text-sm text-muted">Published posts will appear here by platform.</div>}
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data}>
            <defs>
              {PLATFORMS.map((p) => (
                <linearGradient key={p} id={`m-${p}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CHART_COLOR[p]} stopOpacity={0.45} /><stop offset="100%" stopColor={CHART_COLOR[p]} stopOpacity={0} /></linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} stroke="rgba(148,163,255,0.07)" />
            <XAxis dataKey="label" {...axis} />
            <YAxis allowDecimals={false} width={28} {...axis} />
            <Tooltip content={<ChartTooltip nameFormatter={(n) => PLATFORM_META[n as PlatformId]?.name ?? n} />} />
            {series.map((p) => (
              <Area key={p} type="monotone" dataKey={p} name={p} stackId="1" stroke={CHART_COLOR[p]} strokeWidth={2} fill={`url(#m-${p})`} animationDuration={1100} />
            ))}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {!empty && (
        <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted">
          {present.map((p) => <span key={p} className="flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: CHART_COLOR[p] }} />{PLATFORM_META[p].name}</span>)}
        </div>
      )}
    </div>
  );
}

function UpcomingCard({ posts }: { posts?: Post[] }) {
  return (
    <Card className="flex flex-col">
      <CardHeader icon={<CalendarClock />} title="Upcoming schedule" description="Next posts going out" action={<Button asChild size="sm" variant="ghost"><Link href="/calendar">Calendar</Link></Button>} />
      <CardBody className="flex-1 space-y-2 pt-4">
        {!posts && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14" />)}
        {posts && posts.length === 0 && (
          <EmptyState className="py-8" icon={<CalendarClock />} title="Nothing scheduled" description="Schedule a post and it will appear here." action={<Button asChild size="sm" variant="primary"><Link href="/create">Create post</Link></Button>} />
        )}
        {posts?.map((p, i) => (
          <motion.div key={p.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }}>
            <Link href={`/posts/${p.id}`} className="group flex items-center gap-3 rounded-xl border border-transparent p-2 transition-colors hover:border-border hover:bg-white/[0.03]">
              <Thumb post={p} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium">{p.title || p.caption || "Untitled post"}</div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                  <span>{p.scheduledAt ? fmtMY(p.scheduledAt, "EEE d MMM, h:mm a") : "—"}</span>
                  <span className="text-subtle">{p.scheduledAt ? relativeTime(p.scheduledAt) : ""}</span>
                </div>
              </div>
              <PlatformStack platforms={p.platforms.filter((t) => t.enabled).map((t) => t.platform as PlatformId)} size="xs" />
            </Link>
          </motion.div>
        ))}
      </CardBody>
    </Card>
  );
}

export function Thumb({ post, className }: { post: Post; className?: string }) {
  const m = post.media[0];
  return (
    <div className={cn("relative size-11 shrink-0 overflow-hidden rounded-lg bg-surface-3 ring-1 ring-border", className)}>
      {m?.posterUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.posterUrl} alt="" className="size-full object-cover" loading="lazy" />
      ) : (
        <div className="grid size-full place-items-center text-subtle"><FileText className="size-4" /></div>
      )}
      {m?.type === "VIDEO" && <span className="absolute bottom-0.5 right-0.5 rounded bg-black/70 px-1 text-[9px] font-medium">VID</span>}
    </div>
  );
}

const LEVEL_DOT: Record<string, string> = { INFO: "bg-cyan-400", WARN: "bg-amber-400", ERROR: "bg-rose-400", SUCCESS: "bg-emerald-400" };

function ActivityCard({ items }: { items?: DashboardData["activity"] }) {
  return (
    <Card className="flex flex-col">
      <CardHeader icon={<Activity />} title="Recent activity" description="Publishing engine log" />
      <CardBody className="max-h-[300px] flex-1 overflow-y-auto pt-4">
        {!items && <Skeleton className="h-40" />}
        {items?.length === 0 && <div className="py-10 text-center text-sm text-muted">No activity yet.</div>}
        <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-border">
          {items?.map((a) => (
            <li key={a.id} className="relative flex gap-3 pl-5">
              <span className={cn("absolute left-0 top-1.5 size-[11px] rounded-full ring-4 ring-surface", LEVEL_DOT[a.level] ?? "bg-slate-400")} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[13px]">
                  {a.platform && <PlatformIcon platform={a.platform} size="xs" />}
                  <span className="line-clamp-2">{a.message}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-subtle">
                  {a.post ? <Link className="hover:text-muted" href={`/posts/${a.post.id}`}>{a.post.title || "Untitled"}</Link> : null}
                  {a.post ? " · " : ""}{relativeTime(a.createdAt)}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}

function PerformanceCard({ items }: { items?: DashboardData["performance"] }) {
  return (
    <Card>
      <CardHeader icon={<TrendingUp />} title="Content performance" description="Top published content by engagement. “—” means the platform didn't provide that metric, which is different from zero." action={<Button asChild size="sm" variant="ghost"><Link href="/analytics">Analytics</Link></Button>} />
      <CardBody className="pt-4">
        {!items && <Skeleton className="h-24" />}
        {items?.length === 0 && <div className="rounded-xl border border-dashed border-border-strong/70 py-8 text-center text-sm text-muted">Metrics appear after posts are published through a connected API and analytics sync runs.</div>}
        {!!items?.length && (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((p) => (
              <Link key={`${p.postId}-${p.platform}`} href={`/posts/${p.postId}`} className="flex items-center gap-3 rounded-xl border border-border bg-white/[0.02] p-3 transition-colors hover:border-border-strong">
                <PlatformIcon platform={p.platform} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{p.title}</div>
                  <div className="mt-0.5 flex gap-3 text-[11px] text-muted">
                    <span>Views <b className="font-mono text-fg">{fmtMetric(p.views)}</b></span>
                    <span>Engagement <b className="font-mono text-fg">{fmtMetric(p.engagement)}</b></span>
                  </div>
                </div>
                <StatusBadge status="PUBLISHED" className="hidden sm:inline-flex" />
              </Link>
            ))}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
