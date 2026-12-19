"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, ArrowLeft, CalendarX2, CheckCircle2, ClipboardCopy, Copy, Download, ExternalLink, Hand, Loader2, Pencil, RotateCcw, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import type { Issue, Post, PostTarget } from "@/lib/client/types";
import { PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { composeText } from "@/lib/platforms/format";
import { fmtMY, relativeTime } from "@/lib/time";
import { cn } from "@/lib/client/cn";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/badge";
import { Callout, Skeleton } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/shared/page-header";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { IssueList } from "@/components/composer/platform-editor";

type Log = { id: string; level: string; event: string; message: string; platform: PlatformId | null; createdAt: string; data: unknown };
type Detail = Post & { issues: Record<string, Issue[]>; logs: Log[] };

const ACTIVE = new Set(["PUBLISHING", "PROCESSING", "QUEUED"]);

export function PostDetail({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: post, isLoading, error } = useQuery({
    queryKey: ["post", id],
    queryFn: () => api<Detail>(`/api/posts/${id}`),
    refetchInterval: (q) => {
      const d = q.state.data;
      if (!d) return false;
      const soon = d.scheduledAt && new Date(d.scheduledAt).getTime() - Date.now() < 120_000 && d.status === "SCHEDULED";
      return d.platforms.some((p) => ACTIVE.has(p.status)) || soon ? 4000 : false;
    },
  });
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["post", id] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); qc.invalidateQueries({ queryKey: ["notifications"] }); };

  const action = useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => api<{ id?: string; note?: string }>(path, { method: "POST", body }),
    onError: (e) => toast.error(errMsg(e)),
  });

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-12 w-96" /><Skeleton className="h-64" /><Skeleton className="h-64" /></div>;
  if (error || !post) return <Callout tone="error" title="Post not found">{errMsg(error)}</Callout>;

  const run = async (path: string, ok: string, body?: unknown) => { await action.mutateAsync({ path, body }); toast.success(ok); refresh(); };
  const enabled = post.platforms.filter((p) => p.enabled);
  const canUnschedule = post.status === "SCHEDULED" || enabled.some((p) => p.status === "SCHEDULED" || p.status === "QUEUED");

  return (
    <div>
      <Link href="/posts" className="mb-3 inline-flex items-center gap-1.5 text-xs text-muted hover:text-fg"><ArrowLeft className="size-3.5" /> Posts</Link>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{post.title || post.caption.slice(0, 60) || "Untitled post"} <StatusBadge status={post.status} /></span>}
        description={post.scheduledAt ? `Scheduled for ${fmtMY(post.scheduledAt, "EEEE, d MMM yyyy 'at' h:mm a")} MYT (${relativeTime(post.scheduledAt)})` : post.publishedAt ? `Published ${fmtMY(post.publishedAt)} MYT` : `Created ${fmtMY(post.createdAt)} MYT`}
        actions={<>
          {post.needsApproval && !post.approvedAt && <Button variant="primary" onClick={() => run(`/api/posts/${id}/approve`, "Variation approved")}><ShieldCheck /> Approve</Button>}
          <Button asChild variant="secondary"><Link href={`/create?id=${id}`}><Pencil /> Edit</Link></Button>
          <Button variant="secondary" onClick={async () => { const r = await action.mutateAsync({ path: `/api/posts/${id}/duplicate` }); toast.success("Duplicated as draft"); router.push(`/create?id=${r.id}`); }}><Copy /> Duplicate</Button>
          {canUnschedule && <Button variant="secondary" onClick={() => run(`/api/posts/${id}/unschedule`, "Moved back to drafts")}><CalendarX2 /> Unschedule</Button>}
          <Button variant="danger" onClick={() => setConfirmDelete(true)}><Trash2 /> Delete</Button>
        </>}
      />

      {post.needsApproval && !post.approvedAt && <Callout tone="warn" className="mb-5" icon={<ShieldCheck />} title="Repurposed variation awaiting your approval">Review the caption and media, then approve before scheduling. Nothing is published automatically.</Callout>}

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <AnimatePresence initial={false}>
            {enabled.map((t, i) => (
              <motion.div key={t.id} layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
                <TargetCard post={post} t={t} issues={post.issues[t.platform] ?? []} onAction={run} busy={action.isPending} />
              </motion.div>
            ))}
          </AnimatePresence>
          {!enabled.length && <Callout tone="info">No platforms selected. Edit the post to choose platforms.</Callout>}
        </div>
        <div className="space-y-6 xl:col-span-4">
          <Card>
            <CardHeader title="Content" />
            <CardBody className="space-y-3">
              {post.media.length > 0 && (
                <div className="grid grid-cols-3 gap-2">
                  {post.media.map((m) => (
                    <a key={m.id} href={`${m.url}?download=1`} className="group relative aspect-square overflow-hidden rounded-lg bg-surface-3 ring-1 ring-border" title={`Download ${m.name}`}>
                      {m.posterUrl && <img src={m.posterUrl} alt={m.name} className="size-full object-cover" />} {/* eslint-disable-line @next/next/no-img-element */}
                      <span className="absolute inset-0 grid place-items-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100"><Download className="size-4" /></span>
                    </a>
                  ))}
                </div>
              )}
              <div className="whitespace-pre-wrap text-sm text-muted">{post.caption || <i>No caption</i>}</div>
              {post.hashtags.length > 0 && <div className="text-xs text-violet-200">{post.hashtags.join(" ")}</div>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Publishing log" description="Every step the engine took, newest first" />
            <CardBody className="max-h-[520px] overflow-y-auto">
              <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-border">
                {post.logs.map((l) => (
                  <li key={l.id} className="relative pl-5">
                    <span className={cn("absolute left-0 top-1.5 size-[11px] rounded-full ring-4 ring-surface", l.level === "ERROR" ? "bg-rose-400" : l.level === "WARN" ? "bg-amber-400" : l.level === "SUCCESS" ? "bg-emerald-400" : "bg-cyan-400")} />
                    <div className="flex items-center gap-1.5 text-[13px]">{l.platform && <PlatformIcon platform={l.platform} size="xs" />}<span>{l.message}</span></div>
                    <div className="mt-0.5 text-[11px] text-subtle">{fmtMY(l.createdAt, "d MMM, h:mm:ss a")} · {l.event}</div>
                  </li>
                ))}
                {!post.logs.length && <li className="text-sm text-muted">No activity yet.</li>}
              </ol>
            </CardBody>
          </Card>
        </div>
      </div>

      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete} size="sm" title="Delete this post?" description="It is removed from AZREN, including its schedule. Posts that are already live on a platform are NOT deleted there."
        footer={<><Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button><Button variant="danger" loading={action.isPending} onClick={async () => {
          try { const r = await api<{ note?: string }>(`/api/posts/${id}`, { method: "DELETE" }); toast.success("Post deleted", { description: r.note }); qc.invalidateQueries(); router.push("/posts"); } catch (e) { toast.error(errMsg(e)); }
        }}><Trash2 /> Delete</Button></>} />
    </div>
  );
}

function TargetCard({ post, t, issues, onAction, busy }: { post: Post; t: PostTarget; issues: Issue[]; onAction: (path: string, ok: string, body?: unknown) => Promise<void>; busy: boolean }) {
  const p = t.platform as PlatformId;
  const meta = PLATFORM_META[p];
  const [url, setUrl] = React.useState("");
  const text = composeText(p, { caption: t.caption, hashtags: t.hashtags, cta: post.cta, description: t.description, title: t.title });
  const copy = async (v: string, what: string) => { await navigator.clipboard.writeText(v); toast.success(`${what} copied`); };
  const active = ACTIVE.has(t.status);
  return (
    <Card className={cn("overflow-hidden", t.status === "FAILED" && "ring-1 ring-rose-500/30", t.status === "REQUIRES_MANUAL_ACTION" && "ring-1 ring-orange-400/25")}>
      {active && <motion.div className="h-0.5 bg-gradient-to-r from-transparent via-cyan-300 to-transparent" animate={{ x: ["-100%", "100%"] }} transition={{ repeat: Infinity, duration: 1.4, ease: "linear" }} />}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <div className="flex items-center gap-3">
          <PlatformIcon platform={p} size="lg" />
          <div>
            <div className="flex items-center gap-2 font-semibold">{meta.name} {active && <Loader2 className="size-3.5 animate-spin text-cyan-300" />}</div>
            <div className="text-xs text-muted">{t.account ? `${t.account.name}${t.account.username ? ` · @${t.account.username}` : ""}` : meta.publishing === "manual" ? "Manual publishing" : "No account selected"}{t.attempts > 0 ? ` · ${t.attempts} attempt${t.attempts > 1 ? "s" : ""}` : ""}</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={t.status} />
          {t.publishedUrl && <Button asChild size="sm" variant="secondary"><a href={t.publishedUrl} target="_blank" rel="noreferrer"><ExternalLink /> View live</a></Button>}
          {t.status === "FAILED" && <Button size="sm" variant="primary" loading={busy} onClick={() => onAction(`/api/post-platforms/${t.id}/retry`, `Retrying ${meta.name}`)}><RotateCcw /> Retry</Button>}
        </div>
      </div>
      <CardBody className="space-y-3">
        {t.status === "PUBLISHED" && (
          <div className="flex items-center gap-2 text-xs text-emerald-200"><CheckCircle2 className="size-4" /> Confirmed by {meta.name}{t.publishedAt ? ` on ${fmtMY(t.publishedAt)} MYT` : ""}{t.externalPostId ? ` · ID ${t.externalPostId}` : ""}{t.manualCompletedAt ? " (marked manually)" : ""}</div>
        )}
        {t.status === "PROCESSING" && <div className="text-xs text-cyan-200">Uploaded – waiting for {meta.name} to finish processing. Status is checked automatically; it is not counted as published until the platform confirms.</div>}
        {t.errorMessage && t.status !== "PUBLISHED" && (
          <div className="flex items-start gap-2 rounded-lg bg-rose-500/[0.08] px-3 py-2 text-xs text-rose-100"><XCircle className="mt-0.5 size-4 shrink-0 text-rose-300" />{t.errorMessage}</div>
        )}
        {t.warnings.length > 0 && t.warnings.map((w) => <div key={w} className="flex items-start gap-2 text-xs text-amber-100/90"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-300" />{w}</div>)}

        {t.status === "REQUIRES_MANUAL_ACTION" && (
          <div className="rounded-xl border border-orange-400/25 bg-orange-500/[0.06] p-4">
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-orange-100"><Hand className="size-4" /> Manual publishing task</div>
            <div className="whitespace-pre-wrap text-xs leading-relaxed text-orange-50/80">{t.manualInstructions}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => copy(text, "Caption")}><ClipboardCopy /> Copy caption</Button>
              {t.firstComment && <Button size="sm" variant="secondary" onClick={() => copy(t.firstComment!, "First comment")}><ClipboardCopy /> Copy first comment</Button>}
              {p === "YOUTUBE" && t.title && <Button size="sm" variant="secondary" onClick={() => copy(t.title!, "Title")}><ClipboardCopy /> Copy title</Button>}
              {post.media.map((m, i) => <Button key={m.id} asChild size="sm" variant="secondary"><a href={`${m.url}?download=1`}><Download /> {post.media.length > 1 ? `Media ${i + 1}` : "Download media"}</a></Button>)}
              {t.thumbnailUrl && <Button asChild size="sm" variant="secondary"><a href={`${t.thumbnailUrl}?download=1`}><Download /> Thumbnail</a></Button>}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-orange-400/15 pt-3">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste the live post URL (optional)" className="h-9 min-w-56 flex-1 text-xs" />
              <Button size="sm" variant="primary" loading={busy} onClick={() => onAction(`/api/post-platforms/${t.id}/manual-complete`, `${meta.name} marked as published`, { url: url.trim() || null })}><CheckCircle2 /> I posted it</Button>
            </div>
          </div>
        )}

        <details className="group rounded-xl border border-border bg-white/[0.015]">
          <summary className="cursor-pointer list-none px-3 py-2 text-xs text-muted hover:text-fg">Exact text sent to {meta.name} · {[...text].length} chars</summary>
          <div className="whitespace-pre-wrap border-t border-border px-3 py-2 text-[13px]">{text || <i className="text-subtle">empty</i>}</div>
        </details>
        {issues.length > 0 && t.status !== "PUBLISHED" && <IssueList issues={issues} />}
      </CardBody>
    </Card>
  );
}
