"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarClock, Copy, ExternalLink, FileText, Pencil, Search, Send, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import type { Post } from "@/lib/client/types";
import { type PlatformId } from "@/lib/platforms/meta";
import { fmtMY, relativeTime } from "@/lib/time";
import { cn } from "@/lib/client/cn";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState, SegTabs, Skeleton, Tip } from "@/components/ui/misc";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { EMPTY_FILTERS, FilterBar, toQuery, type Filters } from "@/components/shared/filters";
import { Thumb } from "@/components/dashboard/dashboard";

export type View = "published" | "scheduled" | "attention" | "all" | "drafts";

export function PostList({ views, defaultView }: { views: { value: View; label: string }[]; defaultView: View }) {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const [view, setView] = React.useState<View>((params.get("view") as View) ?? defaultView);
  const [filters, setFilters] = React.useState<Filters>(EMPTY_FILTERS);
  const [q, setQ] = React.useState("");
  const [debounced, setDebounced] = React.useState("");
  React.useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const qs = toQuery({ view, platform: filters.platform, contentType: filters.contentType, status: filters.status, q: debounced, take: 100 });
  const { data, isLoading } = useQuery({ queryKey: ["posts", qs], queryFn: () => api<{ items: Post[]; total: number }>(`/api/posts${qs}`), placeholderData: (p) => p });

  const duplicate = async (id: string) => {
    try { const p = await api<Post>(`/api/posts/${id}/duplicate`, { method: "POST" }); toast.success("Duplicated as draft"); router.push(`/create?id=${p.id}`); } catch (e) { toast.error(errMsg(e)); }
  };
  const remove = async (id: string) => {
    if (!confirm("Delete this post from AZREN? Live posts on platforms are not deleted.")) return;
    try { const r = await api<{ note?: string }>(`/api/posts/${id}`, { method: "DELETE" }); toast.success("Deleted", { description: r.note }); qc.invalidateQueries({ queryKey: ["posts"] }); } catch (e) { toast.error(errMsg(e)); }
  };
  const approve = async (id: string) => {
    try { await api(`/api/posts/${id}/approve`, { method: "POST" }); toast.success("Approved – you can schedule it now"); qc.invalidateQueries({ queryKey: ["posts"] }); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {views.length > 1 ? <SegTabs layoutId="post-view" value={view} onChange={(v) => { setView(v); window.history.replaceState(null, "", `?view=${v}`); }} items={views} /> : <div />}
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or caption…" className="h-9 pl-9 text-sm" />
        </div>
      </div>
      <FilterBar value={filters} onChange={setFilters} statuses={view === "all" ? undefined : []} />

      <Card className="overflow-hidden">
        <div className="hidden grid-cols-[minmax(0,1fr)_200px_170px_150px_120px] gap-4 border-b border-border px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-subtle lg:grid">
          <span>Post</span><span>Platforms</span><span>{view === "published" ? "Published" : view === "drafts" ? "Updated" : "Scheduled"}</span><span>Status</span><span className="text-right">Actions</span>
        </div>
        {isLoading && <div className="space-y-2 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14" />)}</div>}
        {data && !data.items.length && (
          <div className="p-6">
            <EmptyState icon={view === "drafts" ? <FileText /> : <Send />} title={view === "drafts" ? "No drafts" : view === "attention" ? "Nothing needs attention" : "No posts here yet"} description={view === "attention" ? "Failed posts and manual publishing tasks show up here." : "Create a post and it will appear here."} action={<Button asChild variant="primary"><Link href="/create">Create post</Link></Button>} />
          </div>
        )}
        <AnimatePresence initial={false}>
          {data?.items.map((p, i) => {
            const targets = p.platforms.filter((t) => t.enabled);
            const date = view === "published" ? p.publishedAt : view === "drafts" ? p.updatedAt : p.scheduledAt ?? p.publishedAt ?? p.updatedAt;
            return (
              <motion.div key={p.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={{ delay: Math.min(i, 12) * 0.025 }}
                className="group grid grid-cols-1 items-center gap-3 border-b border-border/70 px-5 py-3 transition-colors last:border-0 hover:bg-white/[0.02] lg:grid-cols-[minmax(0,1fr)_200px_170px_150px_120px] lg:gap-4">
                <Link href={`/posts/${p.id}`} className="flex min-w-0 items-center gap-3">
                  <Thumb post={p} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium group-hover:text-violet-100">{p.title || p.caption.slice(0, 80) || "Untitled post"}</div>
                    <div className="mt-0.5 flex items-center gap-2 truncate text-xs text-muted">
                      <span>{p.contentType.replace("_", " ").toLowerCase()}</span>
                      {p.sourcePostId && <span className="rounded bg-cyan-500/10 px-1.5 text-[10px] text-cyan-200">repurposed</span>}
                      {p.needsApproval && !p.approvedAt && <span className="rounded bg-amber-500/15 px-1.5 text-[10px] text-amber-200">needs approval</span>}
                    </div>
                  </div>
                </Link>
                <div className="flex flex-wrap gap-1.5">
                  {targets.map((t) => (
                    <Tip key={t.id} content={`${t.platform}: ${t.status.replaceAll("_", " ").toLowerCase()}`}>
                      <span className="relative">
                        <PlatformIcon platform={t.platform as PlatformId} size="sm" />
                        <span className={cn("absolute -right-0.5 -top-0.5 size-2 rounded-full ring-2 ring-surface", t.status === "PUBLISHED" ? "bg-emerald-400" : t.status === "FAILED" ? "bg-rose-400" : t.status === "REQUIRES_MANUAL_ACTION" ? "bg-orange-400" : ["PUBLISHING", "PROCESSING"].includes(t.status) ? "bg-cyan-400" : t.status === "SCHEDULED" || t.status === "QUEUED" ? "bg-violet-400" : "bg-slate-500")} />
                      </span>
                    </Tip>
                  ))}
                </div>
                <div className="text-xs text-muted">{date ? <><div>{fmtMY(date, "d MMM yyyy, h:mm a")}</div><div className="text-subtle">{relativeTime(date)}</div></> : "—"}</div>
                <div><StatusBadge status={p.status} /></div>
                <div className="flex justify-end gap-1">
                  {p.needsApproval && !p.approvedAt && <Tip content="Approve"><Button size="icon-sm" variant="ghost" onClick={() => approve(p.id)} aria-label="Approve"><ShieldCheck /></Button></Tip>}
                  {targets.find((t) => t.publishedUrl) && <Tip content="View live"><Button asChild size="icon-sm" variant="ghost"><a href={targets.find((t) => t.publishedUrl)!.publishedUrl!} target="_blank" rel="noreferrer" aria-label="View live"><ExternalLink /></a></Button></Tip>}
                  <Tip content="Edit"><Button asChild size="icon-sm" variant="ghost"><Link href={`/create?id=${p.id}`} aria-label="Edit"><Pencil /></Link></Button></Tip>
                  <Tip content="Duplicate"><Button size="icon-sm" variant="ghost" onClick={() => duplicate(p.id)} aria-label="Duplicate"><Copy /></Button></Tip>
                  <Tip content="Delete"><Button size="icon-sm" variant="ghost" onClick={() => remove(p.id)} aria-label="Delete" className="hover:text-rose-300"><Trash2 /></Button></Tip>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </Card>
      {data && data.total > data.items.length && <div className="text-center text-xs text-muted">Showing {data.items.length} of {data.total}. Refine with search or filters.</div>}
    </div>
  );
}
