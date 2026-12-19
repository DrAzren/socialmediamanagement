"use client";
import * as React from "react";
import { createPortal } from "react-dom";
import { useMounted } from "@/lib/client/hooks";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragStartEvent } from "@dnd-kit/core";
import { TZDate } from "@date-fns/tz";
import { addDays, addMonths, addWeeks, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, startOfDay, startOfMonth, startOfWeek, subDays, subMonths, subWeeks } from "date-fns";
import { CalendarClock, CalendarX2, ChevronLeft, ChevronRight, Copy, ExternalLink, FileText, GripVertical, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, errMsg } from "@/lib/client/api";
import type { Post } from "@/lib/client/types";
import { CHART_COLOR, PLATFORM_META, TIMEZONE, type PlatformId } from "@/lib/platforms/meta";
import { fmtMY, fromMYLocal } from "@/lib/time";
import { cn } from "@/lib/client/cn";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegTabs, Skeleton, Tip } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { PlatformIcon, PlatformStack } from "@/components/shared/platform-icon";
import { EMPTY_FILTERS, FilterBar, type Filters } from "@/components/shared/filters";
import { Thumb } from "@/components/dashboard/dashboard";

type ViewMode = "month" | "week" | "day" | "agenda";
const STATUS_BAR: Record<string, string> = {
  DRAFT: "border-l-slate-400", SCHEDULED: "border-l-violet-400", PUBLISHING: "border-l-cyan-400", PUBLISHED: "border-l-emerald-400",
  PARTIALLY_PUBLISHED: "border-l-amber-400", FAILED: "border-l-rose-400", REQUIRES_MANUAL_ACTION: "border-l-orange-400",
};
const DRAGGABLE = new Set(["SCHEDULED", "DRAFT", "FAILED"]);
const HOURS = Array.from({ length: 24 }, (_, i) => i);

const tz = (d: Date | number) => new TZDate(typeof d === "number" ? d : d.getTime(), TIMEZONE);
const dayKey = (d: Date) => format(tz(d), "yyyy-MM-dd");
const postDate = (p: Post) => new Date(p.scheduledAt ?? p.publishedAt ?? p.createdAt);

export function ContentCalendar() {
  const router = useRouter();
  const qc = useQueryClient();
  const [view, setView] = React.useState<ViewMode>("month");
  const [cursor, setCursor] = React.useState(() => tz(Date.now()));
  const [filters, setFilters] = React.useState<Filters>(EMPTY_FILTERS);
  const [active, setActive] = React.useState<Post | null>(null);
  const [dragging, setDragging] = React.useState<Post | null>(null);
  const [direction, setDirection] = React.useState(0);

  const range = React.useMemo(() => {
    if (view === "month") return { from: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }), to: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }) };
    if (view === "week") return { from: startOfWeek(cursor, { weekStartsOn: 1 }), to: endOfWeek(cursor, { weekStartsOn: 1 }) };
    if (view === "day") return { from: startOfDay(cursor), to: addDays(startOfDay(cursor), 1) };
    return { from: startOfDay(cursor), to: addDays(startOfDay(cursor), 31) };
  }, [view, cursor]);

  const qs = new URLSearchParams({ from: range.from.toISOString(), to: range.to.toISOString() });
  if (filters.platform) qs.append("platform", filters.platform);
  if (filters.status) qs.append("status", filters.status);
  if (filters.contentType) qs.set("contentType", filters.contentType);
  const { data, isLoading } = useQuery({ queryKey: ["calendar", qs.toString()], queryFn: () => api<{ items: Post[] }>(`/api/calendar?${qs}`), placeholderData: (p) => p, refetchInterval: 30_000 });
  const { data: drafts } = useQuery({ queryKey: ["posts", "calendar-drafts"], queryFn: () => api<{ items: Post[] }>("/api/posts?view=drafts&take=30") });

  const byDay = React.useMemo(() => {
    const m = new Map<string, Post[]>();
    for (const p of data?.items ?? []) {
      const k = dayKey(postDate(p));
      m.set(k, [...(m.get(k) ?? []), p].sort((a, b) => postDate(a).getTime() - postDate(b).getTime()));
    }
    return m;
  }, [data]);

  const nav = (dir: -1 | 1) => {
    setDirection(dir);
    setCursor((c) => tz((view === "month" ? (dir > 0 ? addMonths : subMonths)(c, 1) : view === "week" ? (dir > 0 ? addWeeks : subWeeks)(c, 1) : (dir > 0 ? addDays : subDays)(c, view === "agenda" ? 30 : 1)).getTime()));
  };
  const title = view === "month" ? format(cursor, "MMMM yyyy") : view === "week" ? `${format(range.from, "d MMM")} – ${format(range.to, "d MMM yyyy")}` : view === "day" ? format(cursor, "EEEE, d MMMM yyyy") : `${format(range.from, "d MMM")} – ${format(range.to, "d MMM yyyy")}`;

  const mounted = useMounted();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor));
  const onDragStart = (e: DragStartEvent) => setDragging((e.active.data.current as { post: Post }).post);
  const onDragEnd = async (e: DragEndEvent) => {
    setDragging(null);
    const post = (e.active.data.current as { post: Post } | undefined)?.post;
    const target = e.over?.data.current as { day: string; hour?: number } | undefined;
    if (!post || !target) return;
    const prev = post.scheduledAt ? fmtMY(post.scheduledAt, "HH:mm") : "09:00";
    const time = target.hour !== undefined ? `${String(target.hour).padStart(2, "0")}:${prev.slice(3)}` : prev;
    const when = fromMYLocal(`${target.day}T${time}`);
    if (post.scheduledAt && Math.abs(new Date(post.scheduledAt).getTime() - when.getTime()) < 60_000) return;
    if (when.getTime() < Date.now()) { toast.error("Can't schedule in the past."); return; }
    // optimistic move
    const key = ["calendar", qs.toString()];
    const before = qc.getQueryData<{ items: Post[] }>(key);
    qc.setQueryData<{ items: Post[] }>(key, (d) => d && ({ items: [...d.items.filter((x) => x.id !== post.id), { ...post, scheduledAt: when.toISOString(), status: "SCHEDULED" }] }));
    try {
      await api(`/api/posts/${post.id}/schedule`, { body: { scheduledAt: when.toISOString() } });
      toast.success(`${post.status === "DRAFT" ? "Scheduled" : "Rescheduled"} for ${fmtMY(when, "EEE d MMM, h:mm a")} MYT`);
    } catch (err) {
      qc.setQueryData(key, before);
      toast.error(errMsg(err), { description: err instanceof ApiError && err.details ? "Open the post to fix validation issues." : undefined });
    } finally {
      qc.invalidateQueries({ queryKey: ["calendar"] });
      qc.invalidateQueries({ queryKey: ["posts"] });
    }
  };

  const today = tz(Date.now());
  return (
    <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button size="icon" variant="secondary" onClick={() => nav(-1)} aria-label="Previous"><ChevronLeft /></Button>
          <Button size="icon" variant="secondary" onClick={() => nav(1)} aria-label="Next"><ChevronRight /></Button>
          <Button size="sm" variant="ghost" onClick={() => setCursor(tz(Date.now()))}>Today</Button>
          <motion.h2 key={title} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="ml-2 font-display text-lg font-semibold">{title}</motion.h2>
        </div>
        <SegTabs layoutId="cal-view" value={view} onChange={setView} items={[{ value: "month", label: "Month" }, { value: "week", label: "Week" }, { value: "day", label: "Day" }, { value: "agenda", label: "Agenda" }]} />
      </div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <FilterBar value={filters} onChange={setFilters} />
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
          {(["DRAFT", "SCHEDULED", "PUBLISHING", "PUBLISHED", "FAILED", "REQUIRES_MANUAL_ACTION"] as const).map((s) => <span key={s} className="flex items-center gap-1"><span className={cn("h-3 w-1 rounded-full border-l-[3px]", STATUS_BAR[s])} />{s === "REQUIRES_MANUAL_ACTION" ? "Manual" : s[0] + s.slice(1).toLowerCase()}</span>)}
        </div>
      </div>

      <div className="grid gap-6 2xl:grid-cols-[1fr_280px]">
        <Card className="relative overflow-hidden">
          {isLoading && !data && <div className="p-4"><Skeleton className="h-[640px]" /></div>}
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            <motion.div key={`${view}-${range.from.toISOString()}`} custom={direction} initial={{ opacity: 0, x: direction * 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: direction * -30 }} transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}>
              {view === "month" && data && <MonthView cursor={cursor} from={range.from} byDay={byDay} today={today} onOpen={setActive} onMore={(d) => { setCursor(tz(d.getTime())); setView("day"); }} />}
              {(view === "week" || view === "day") && data && <TimeGrid days={view === "week" ? Array.from({ length: 7 }, (_, i) => addDays(range.from, i)) : [startOfDay(cursor)]} byDay={byDay} today={today} onOpen={setActive} />}
              {view === "agenda" && data && <AgendaView from={range.from} byDay={byDay} onOpen={setActive} />}
            </motion.div>
          </AnimatePresence>
        </Card>

        <Card className="h-fit p-4">
          <div className="mb-1 flex items-center justify-between">
            <div className="text-sm font-semibold">Unscheduled drafts</div>
            <Button asChild size="icon-sm" variant="ghost"><Link href="/create" aria-label="New post"><Plus /></Link></Button>
          </div>
          <div className="mb-3 text-xs text-muted">Drag a draft onto a day to schedule it.</div>
          <div className="space-y-2">
            {drafts?.items.filter((d) => !d.needsApproval || d.approvedAt).map((p) => <DraggablePost key={p.id} post={p} onOpen={setActive} variant="tray" />)}
            {drafts && !drafts.items.length && <div className="rounded-xl border border-dashed border-border-strong/70 p-4 text-center text-xs text-muted">No drafts</div>}
          </div>
        </Card>
      </div>

      {/* Portalled to <body>: the animated page wrapper creates a containing block that would offset a fixed overlay. */}
      {mounted && createPortal(
        <DragOverlay dropAnimation={{ duration: 180, easing: "cubic-bezier(0.16,1,0.3,1)" }}>
          {dragging && <motion.div initial={{ scale: 1, rotate: 0 }} animate={{ scale: 1.04, rotate: -1.5 }} className="w-56"><PostChip post={dragging} dragging /></motion.div>}
        </DragOverlay>,
        document.body,
      )}

      <PostQuickView post={active} onClose={() => setActive(null)} onChanged={() => { qc.invalidateQueries({ queryKey: ["calendar"] }); qc.invalidateQueries({ queryKey: ["posts"] }); }} router={router} />
    </DndContext>
  );
}

function MonthView({ cursor, from, byDay, today, onOpen, onMore }: { cursor: Date; from: Date; byDay: Map<string, Post[]>; today: Date; onOpen: (p: Post) => void; onMore: (d: Date) => void }) {
  const days = Array.from({ length: 42 }, (_, i) => addDays(from, i));
  const weeks = days.length / 7;
  return (
    <div>
      <div className="grid grid-cols-7 border-b border-border text-[11px] font-semibold uppercase tracking-wider text-subtle">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="px-3 py-2.5">{d}</div>)}
      </div>
      <div className="grid grid-cols-7" style={{ gridTemplateRows: `repeat(${weeks}, minmax(118px, 1fr))` }}>
        {days.map((d) => <DayCell key={d.toISOString()} day={d} inMonth={isSameMonth(d, cursor)} isToday={isSameDay(d, today)} posts={byDay.get(dayKey(d)) ?? []} onOpen={onOpen} onMore={() => onMore(d)} />)}
      </div>
    </div>
  );
}

function DayCell({ day, inMonth, isToday, posts, onOpen, onMore }: { day: Date; inMonth: boolean; isToday: boolean; posts: Post[]; onOpen: (p: Post) => void; onMore: () => void }) {
  const key = dayKey(day);
  const { setNodeRef, isOver } = useDroppable({ id: `day-${key}`, data: { day: key } });
  const past = startOfDay(day).getTime() < startOfDay(tz(Date.now())).getTime();
  return (
    <div ref={setNodeRef} data-day={key} className={cn("group relative min-w-0 border-b border-r border-border/70 p-1.5 transition-colors [&:nth-child(7n)]:border-r-0", !inMonth && "bg-black/20", isOver && "bg-violet-500/10 ring-2 ring-inset ring-violet-400/50", past && "bg-black/10")}>
      <div className="mb-1 flex items-center justify-between px-1">
        <span className={cn("grid size-6 place-items-center rounded-full text-xs", isToday ? "bg-gradient-to-br from-violet-500 to-cyan-400 font-semibold text-white" : inMonth ? "text-fg" : "text-subtle")}>{format(day, "d")}</span>
        {!past && (
          <Tip content="Create post on this day">
            <Link href={`/create?date=${key}`} className="grid size-5 place-items-center rounded-md text-muted opacity-0 transition-opacity hover:bg-white/10 hover:text-fg group-hover:opacity-100 focus:opacity-100" aria-label={`Create post on ${key}`}><Plus className="size-3.5" /></Link>
          </Tip>
        )}
      </div>
      <div className="space-y-1">
        {posts.slice(0, 3).map((p) => <DraggablePost key={p.id} post={p} onOpen={onOpen} />)}
        {posts.length > 3 && <button onClick={onMore} className="w-full rounded-md px-1.5 py-0.5 text-left text-[11px] text-muted hover:bg-white/5 hover:text-fg">+{posts.length - 3} more</button>}
      </div>
    </div>
  );
}

function DraggablePost({ post, onOpen, variant = "chip" }: { post: Post; onOpen: (p: Post) => void; variant?: "chip" | "tray" }) {
  const can = DRAGGABLE.has(post.status) && !post.platforms.some((t) => ["PUBLISHED", "PUBLISHING", "PROCESSING"].includes(t.status));
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: `post-${post.id}-${variant}`, data: { post }, disabled: !can });
  return (
    <div ref={setNodeRef} {...attributes} {...listeners} className={cn(isDragging && "opacity-30", can ? "cursor-grab active:cursor-grabbing" : "cursor-pointer")} onClick={() => onOpen(post)} role="button" aria-label={`Open ${post.title || "post"}`}>
      {variant === "tray" ? (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-surface/60 p-2 transition-colors hover:border-border-strong">
          <GripVertical className="size-3.5 shrink-0 text-subtle" />
          <Thumb post={post} className="size-8" />
          <div className="min-w-0 flex-1"><div className="truncate text-xs font-medium">{post.title || post.caption || "Untitled"}</div><PlatformStack platforms={post.platforms.filter((t) => t.enabled).map((t) => t.platform as PlatformId)} size="xs" max={4} /></div>
        </div>
      ) : <PostChip post={post} />}
    </div>
  );
}

function PostChip({ post, dragging, showTime = true }: { post: Post; dragging?: boolean; showTime?: boolean }) {
  const plats = post.platforms.filter((t) => t.enabled).map((t) => t.platform as PlatformId);
  const color = plats[0] ? CHART_COLOR[plats[0]] : "#8b5cf6";
  return (
    <motion.div layout whileHover={{ x: 1 }} className={cn("relative overflow-hidden rounded-md border-l-[3px] bg-surface-2/90 px-1.5 py-1 text-[11px] ring-1 ring-white/5 transition-shadow hover:ring-white/15", STATUS_BAR[post.status] ?? "border-l-slate-400", dragging && "shadow-2xl shadow-violet-900/50 ring-violet-400/50")}
      style={{ backgroundImage: `linear-gradient(90deg, ${color}22, transparent 70%)` }}>
      <div className="flex items-center gap-1">
        {showTime && <span className="shrink-0 font-mono text-[10px] text-muted">{fmtMY(postDate(post), "HH:mm")}</span>}
        <span className="truncate font-medium">{post.title || post.caption || "Untitled"}</span>
      </div>
      <div className="mt-0.5 flex items-center gap-0.5">
        {plats.slice(0, 6).map((p) => <PlatformIcon key={p} platform={p} size="xs" className="size-4 rounded [&_svg]:size-2.5" />)}
      </div>
    </motion.div>
  );
}

function TimeGrid({ days, byDay, today, onOpen }: { days: Date[]; byDay: Map<string, Post[]>; today: Date; onOpen: (p: Post) => void }) {
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => { scroller.current?.scrollTo({ top: 7 * 56 }); }, []);
  const nowHour = Number(fmtMY(new Date(), "H")) + Number(fmtMY(new Date(), "m")) / 60;
  return (
    <div>
      <div className="grid border-b border-border" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0,1fr))` }}>
        <div />
        {days.map((d) => (
          <div key={d.toISOString()} className="px-2 py-2.5 text-center">
            <div className="text-[11px] uppercase tracking-wider text-subtle">{format(d, "EEE")}</div>
            <div className={cn("mx-auto mt-0.5 grid size-8 place-items-center rounded-full text-sm font-semibold", isSameDay(d, today) && "bg-gradient-to-br from-violet-500 to-cyan-400 text-white")}>{format(d, "d")}</div>
          </div>
        ))}
      </div>
      <div ref={scroller} className="relative max-h-[640px] overflow-y-auto">
        <div className="grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(0,1fr))` }}>
          {HOURS.map((h) => (
            <React.Fragment key={h}>
              <div className="h-14 border-b border-border/50 pr-2 pt-1 text-right font-mono text-[10px] text-subtle">{format(new Date(2020, 0, 1, h), "h a")}</div>
              {days.map((d) => <HourCell key={d.toISOString() + h} day={d} hour={h} posts={(byDay.get(dayKey(d)) ?? []).filter((p) => Number(fmtMY(postDate(p), "H")) === h)} onOpen={onOpen} isNow={isSameDay(d, today) && Math.floor(nowHour) === h} nowFrac={nowHour % 1} />)}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

function HourCell({ day, hour, posts, onOpen, isNow, nowFrac }: { day: Date; hour: number; posts: Post[]; onOpen: (p: Post) => void; isNow: boolean; nowFrac: number }) {
  const key = dayKey(day);
  const { setNodeRef, isOver } = useDroppable({ id: `slot-${key}-${hour}`, data: { day: key, hour } });
  const past = new Date(fromMYLocal(`${key}T${String(hour).padStart(2, "0")}:59`)).getTime() < Date.now();
  return (
    <div ref={setNodeRef} className={cn("group relative min-h-14 border-b border-l border-border/50 p-0.5", isOver && "bg-violet-500/15", past && "bg-black/15")}>
      {isNow && <div className="pointer-events-none absolute inset-x-0 z-10 h-px bg-rose-400" style={{ top: `${nowFrac * 100}%` }}><span className="absolute -left-1 -top-1 size-2 rounded-full bg-rose-400" /></div>}
      {!past && !posts.length && <Link href={`/create?date=${key}&time=${String(hour).padStart(2, "0")}:00`} className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100" aria-label="Create post at this time"><Plus className="size-3.5 text-subtle" /></Link>}
      <div className="relative space-y-0.5">{posts.map((p) => <DraggablePost key={p.id} post={p} onOpen={onOpen} />)}</div>
    </div>
  );
}

function AgendaView({ from, byDay, onOpen }: { from: Date; byDay: Map<string, Post[]>; onOpen: (p: Post) => void }) {
  const days = Array.from({ length: 31 }, (_, i) => addDays(from, i)).filter((d) => byDay.get(dayKey(d))?.length);
  if (!days.length) return <div className="p-12 text-center text-sm text-muted">Nothing scheduled in the next 30 days. <Link className="text-violet-300 hover:underline" href="/create">Create a post</Link></div>;
  return (
    <div className="divide-y divide-border">
      {days.map((d) => (
        <div key={d.toISOString()} className="grid gap-3 p-4 sm:grid-cols-[140px_1fr]">
          <div><div className="font-display text-2xl font-semibold">{format(d, "d")}</div><div className="text-xs text-muted">{format(d, "EEEE, MMM")}</div></div>
          <div className="space-y-2">
            {byDay.get(dayKey(d))!.map((p, i) => (
              <motion.button key={p.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} onClick={() => onOpen(p)} className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface/50 p-2.5 text-left transition-colors hover:border-border-strong">
                <span className="w-16 shrink-0 font-mono text-xs text-muted">{fmtMY(postDate(p), "h:mm a")}</span>
                <Thumb post={p} className="size-9" />
                <span className="min-w-0 flex-1 truncate text-sm">{p.title || p.caption || "Untitled"}</span>
                <PlatformStack platforms={p.platforms.filter((t) => t.enabled).map((t) => t.platform as PlatformId)} size="xs" />
                <StatusBadge status={p.status} className="hidden md:inline-flex" />
              </motion.button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function PostQuickView({ post, onClose, onChanged, router }: { post: Post | null; onClose: () => void; onChanged: () => void; router: ReturnType<typeof useRouter> }) {
  const [busy, setBusy] = React.useState<string | null>(null);
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast.success(ok); onChanged(); onClose(); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const p = post;
  return (
    <Dialog open={Boolean(p)} onOpenChange={(o) => !o && onClose()} size="md" title={p?.title || p?.caption.slice(0, 60) || "Untitled post"} description={p ? (p.scheduledAt ? `${fmtMY(p.scheduledAt, "EEEE, d MMM yyyy 'at' h:mm a")} MYT` : "Not scheduled") : ""}
      footer={p && <>
        {p.status === "SCHEDULED" && <Button variant="ghost" loading={busy === "un"} onClick={() => act("un", () => api(`/api/posts/${p.id}/unschedule`, { method: "POST" }), "Moved back to drafts")}><CalendarX2 /> Unschedule</Button>}
        <Button variant="ghost" loading={busy === "dup"} onClick={() => act("dup", async () => { const n = await api<Post>(`/api/posts/${p.id}/duplicate`, { method: "POST" }); router.push(`/create?id=${n.id}`); }, "Duplicated")}><Copy /> Duplicate</Button>
        <Button variant="danger" loading={busy === "del"} onClick={() => confirm("Delete this post? Live posts on platforms are not deleted.") && act("del", () => api(`/api/posts/${p.id}`, { method: "DELETE" }), "Deleted")}><Trash2 /> Delete</Button>
        <Button variant="secondary" onClick={() => router.push(`/posts/${p.id}`)}><ExternalLink /> Status</Button>
        <Button variant="primary" onClick={() => router.push(`/create?id=${p.id}`)}><Pencil /> Open editor</Button>
      </>}>
      {p && (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <Thumb post={p} className="size-20" />
            <div className="min-w-0 flex-1 space-y-2">
              <StatusBadge status={p.status} />
              <div className="line-clamp-4 whitespace-pre-wrap text-sm text-muted">{p.caption || <i>No caption</i>}</div>
            </div>
          </div>
          <div className="space-y-1.5">
            {p.platforms.filter((t) => t.enabled).map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[0.02] px-2.5 py-1.5 text-xs">
                <span className="flex items-center gap-2"><PlatformIcon platform={t.platform as PlatformId} size="xs" />{PLATFORM_META[t.platform as PlatformId].name}</span>
                <span className="flex items-center gap-2">{t.publishedUrl && <a href={t.publishedUrl} target="_blank" rel="noreferrer" className="text-sky-300 hover:underline">view</a>}<StatusBadge status={t.status} /></span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-subtle"><CalendarClock className="size-3" /> Drag the item on the calendar to reschedule. <FileText className="ml-2 size-3" /> {p.contentType.replace("_", " ").toLowerCase()}</div>
        </div>
      )}
    </Dialog>
  );
}
