"use client";
import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Download, Film, Frame, Grid3x3, ImageIcon, List, PenSquare, Search, Sparkles, Tag, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import type { Asset } from "@/lib/client/types";
import { cn, fmtBytes } from "@/lib/client/cn";
import { fmtDur, ratioLabel } from "@/lib/platforms/validate";
import { fmtMY } from "@/lib/time";
import { CATEGORY_LABEL, MEDIA_CATEGORIES, SOURCE_LABEL } from "@/lib/client/categories";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { EmptyState, SegTabs, Skeleton, Tip } from "@/components/ui/misc";
import { Dialog } from "@/components/ui/dialog";
import { Dropzone } from "./dropzone";

type LibAsset = Asset & { usedIn: number };

export function MediaLibrary() {
  const qc = useQueryClient();
  const [layout, setLayout] = React.useState<"grid" | "list">("grid");
  const [category, setCategory] = React.useState("");
  const [type, setType] = React.useState<"" | "IMAGE" | "VIDEO">("");
  const [sort, setSort] = React.useState("newest");
  const [tag, setTag] = React.useState("");
  const [q, setQ] = React.useState("");
  const [dq, setDq] = React.useState("");
  const [upload, setUpload] = React.useState(false);
  const [selected, setSelected] = React.useState<LibAsset | null>(null);
  React.useEffect(() => { const t = setTimeout(() => setDq(q), 250); return () => clearTimeout(t); }, [q]);

  const params = new URLSearchParams({ sort, take: "200" });
  if (category) params.set("category", category);
  if (type) params.set("type", type);
  if (tag) params.set("tag", tag);
  if (dq) params.set("q", dq);
  const { data, isLoading } = useQuery({ queryKey: ["media", params.toString()], queryFn: () => api<{ items: LibAsset[]; total: number; tags: { tag: string; n: number }[] }>(`/api/media?${params}`), placeholderData: (p) => p });

  return (
    <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
      <aside className="space-y-5">
        <Button variant="primary" className="w-full" onClick={() => setUpload(true)}><Upload /> Upload media</Button>
        <nav className="space-y-0.5">
          <CatButton active={!category} onClick={() => setCategory("")} label="All media" />
          {MEDIA_CATEGORIES.map((c) => <CatButton key={c.id} active={category === c.id} onClick={() => setCategory(c.id)} label={c.label} />)}
        </nav>
        {!!data?.tags.length && (
          <div>
            <div className="mb-2 flex items-center gap-1.5 px-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-subtle"><Tag className="size-3" /> Tags</div>
            <div className="flex flex-wrap gap-1.5 px-1">
              {data.tags.map((t) => (
                <button key={t.tag} onClick={() => setTag(tag === t.tag ? "" : t.tag)} className={cn("rounded-full px-2 py-0.5 text-[11px] ring-1 transition-colors", tag === t.tag ? "bg-violet-500/25 text-violet-100 ring-violet-400/40" : "text-muted ring-border hover:text-fg")}>#{t.tag} <span className="text-subtle">{t.n}</span></button>
              ))}
            </div>
          </div>
        )}
      </aside>

      <div className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-subtle" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or tag…" className="h-9 pl-9 text-sm" />
          </div>
          <SegTabs layoutId="media-type" value={type} onChange={setType} items={[{ value: "", label: "All" }, { value: "IMAGE", label: <><ImageIcon className="size-3" />Images</> }, { value: "VIDEO", label: <><Film className="size-3" />Videos</> }]} />
          <Select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 w-auto text-xs">
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="name">Name A–Z</option><option value="size">Largest first</option>
          </Select>
          <SegTabs layoutId="media-layout" value={layout} onChange={setLayout} items={[{ value: "grid", label: <Grid3x3 className="size-3.5" /> }, { value: "list", label: <List className="size-3.5" /> }]} />
        </div>
        <div className="flex items-center gap-2 text-xs text-muted">
          {data ? `${data.total} item${data.total === 1 ? "" : "s"}` : "Loading…"}
          {tag && <Badge className="bg-violet-500/15 text-violet-100">#{tag}<button onClick={() => setTag("")} aria-label="Clear tag"><X className="size-3" /></button></Badge>}
        </div>

        {isLoading && <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">{Array.from({ length: 10 }).map((_, i) => <Skeleton key={i} className="aspect-square" />)}</div>}
        {data && !data.items.length && <EmptyState icon={<ImageIcon />} title="No media found" description="Upload images and videos, generate visuals in AI Creative Studio, or design thumbnails." action={<Button variant="primary" onClick={() => setUpload(true)}><Upload /> Upload</Button>} />}

        {layout === "grid" ? (
          <motion.div layout className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
            <AnimatePresence initial={false}>
              {data?.items.map((a, i) => (
                <motion.button layout key={a.id} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ delay: Math.min(i, 20) * 0.02 }} whileHover={{ y: -3 }}
                  onClick={() => setSelected(a)} className="group overflow-hidden rounded-2xl border border-border bg-surface text-left ring-focus hover:border-border-strong">
                  <div className="relative aspect-square overflow-hidden bg-surface-3">
                    {a.posterUrl ? <img src={a.posterUrl} alt={a.name} loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-105" /> : <div className="grid size-full place-items-center text-subtle"><Film className="size-8" /></div>} {/* eslint-disable-line @next/next/no-img-element */}
                    {a.type === "VIDEO" && <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10px]">{a.durationSec ? fmtDur(a.durationSec) : "VIDEO"}</span>}
                    {a.source !== "UPLOAD" && <span className="absolute left-2 top-2 flex items-center gap-1 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px]">{a.source === "HIGGSFIELD" ? <Sparkles className="size-3 text-fuchsia-300" /> : <Frame className="size-3 text-cyan-300" />}{SOURCE_LABEL[a.source]}</span>}
                  </div>
                  <div className="p-3">
                    <div className="truncate text-[13px] font-medium">{a.name}</div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-muted">
                      <span>{a.width && a.height ? `${ratioLabel(a.width, a.height)} · ` : ""}{fmtBytes(a.sizeBytes)}</span>
                      {a.usedIn > 0 && <span className="text-cyan-300">in {a.usedIn} post{a.usedIn > 1 ? "s" : ""}</span>}
                    </div>
                  </div>
                </motion.button>
              ))}
            </AnimatePresence>
          </motion.div>
        ) : (
          <Card className="overflow-hidden">
            {data?.items.map((a) => (
              <button key={a.id} onClick={() => setSelected(a)} className="flex w-full items-center gap-4 border-b border-border/70 px-4 py-2.5 text-left last:border-0 hover:bg-white/[0.02]">
                <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-surface-3">{a.posterUrl && <img src={a.posterUrl} alt="" className="size-full object-cover" />}</div> {/* eslint-disable-line @next/next/no-img-element */}
                <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{a.name}</div><div className="text-xs text-muted">{CATEGORY_LABEL[a.category]} · {SOURCE_LABEL[a.source]}{a.tags.length ? ` · ${a.tags.map((t) => `#${t}`).join(" ")}` : ""}</div></div>
                <div className="hidden w-28 text-xs text-muted md:block">{a.width && a.height ? `${a.width}×${a.height}` : "—"}</div>
                <div className="hidden w-16 text-xs text-muted md:block">{a.durationSec ? fmtDur(a.durationSec) : "—"}</div>
                <div className="w-20 text-right text-xs text-muted">{fmtBytes(a.sizeBytes)}</div>
                <div className="hidden w-32 text-right text-xs text-subtle lg:block">{fmtMY(a.createdAt, "d MMM yyyy")}</div>
              </button>
            ))}
          </Card>
        )}
      </div>

      <Dialog open={upload} onOpenChange={setUpload} title="Upload media" description="Files are validated on the server (type, size, real content) and stored in your private storage." size="md">
        <UploadForm onDone={() => { setUpload(false); qc.invalidateQueries({ queryKey: ["media"] }); }} />
      </Dialog>
      <AssetDialog asset={selected} onClose={() => setSelected(null)} onChanged={() => qc.invalidateQueries({ queryKey: ["media"] })} />
    </div>
  );
}

function CatButton({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className={cn("relative flex w-full items-center rounded-lg px-3 py-1.5 text-left text-[13px] transition-colors", active ? "text-fg" : "text-muted hover:text-fg")}>
      {active && <motion.span layoutId="media-cat" className="absolute inset-0 rounded-lg bg-surface-3 ring-1 ring-border-strong" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
      <span className="relative">{label}</span>
    </button>
  );
}

function UploadForm({ onDone }: { onDone: () => void }) {
  const [category, setCategory] = React.useState("");
  return (
    <div className="space-y-4">
      <Field label="Category" hint="optional – auto-detected from file type">
        <Select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">Auto (Images / Videos)</option>
          {MEDIA_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
      </Field>
      <Dropzone category={category || undefined} onUploaded={(a) => { toast.success(`${a.length} file${a.length > 1 ? "s" : ""} uploaded`); onDone(); }} />
    </div>
  );
}

function AssetDialog({ asset, onClose, onChanged }: { asset: LibAsset | null; onClose: () => void; onChanged: () => void }) {
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [tags, setTags] = React.useState("");
  React.useEffect(() => { if (asset) { setName(asset.name); setCategory(asset.category); setTags(asset.tags.join(", ")); } }, [asset]);
  const save = useMutation({
    mutationFn: () => api(`/api/media/${asset!.id}`, { method: "PATCH", body: { name, category, tags: tags.split(",").map((t) => t.trim().replace(/^#/, "")).filter(Boolean) } }),
    onSuccess: () => { toast.success("Saved"); onChanged(); onClose(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: () => api(`/api/media/${asset!.id}`, { method: "DELETE" }),
    onSuccess: () => { toast.success("Deleted"); onChanged(); onClose(); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const a = asset;
  return (
    <Dialog open={Boolean(a)} onOpenChange={(o) => !o && onClose()} size="xl" title={a?.name ?? ""} description={a ? `${SOURCE_LABEL[a.source]} · added ${fmtMY(a.createdAt)}` : ""}
      footer={a && <>
        <Button variant="danger" className="mr-auto" loading={del.isPending} onClick={() => confirm("Delete this file permanently?") && del.mutate()}><Trash2 /> Delete</Button>
        <Button asChild variant="ghost"><a href={`${a.url}?download=1`}><Download /> Download</a></Button>
        {a.type === "IMAGE" && <Button asChild variant="secondary"><Link href={`/thumbnails?asset=${a.id}`}><Frame /> Thumbnail Studio</Link></Button>}
        {a.type === "VIDEO" && <Button asChild variant="secondary"><Link href={`/repurpose?asset=${a.id}`}>Repurpose</Link></Button>}
        <Button asChild variant="secondary"><Link href={`/create?media=${a.id}`}><PenSquare /> Use in post</Link></Button>
        <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Save changes</Button>
      </>}>
      {a && (
        <div className="grid gap-6 md:grid-cols-[1.4fr_1fr]">
          <div className="grid max-h-[60vh] place-items-center overflow-hidden rounded-xl bg-black">
            {a.type === "VIDEO" ? <video src={a.url} poster={a.posterUrl ?? undefined} controls playsInline className="max-h-[60vh] w-full" /> : <img src={a.url} alt={a.name} className="max-h-[60vh] w-full object-contain" />} {/* eslint-disable-line @next/next/no-img-element */}
          </div>
          <div className="space-y-4">
            <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value)}>{MEDIA_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select></Field>
            <Field label="Tags" hint="comma separated"><Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="burnout, workplace, tips" /></Field>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl border border-border bg-bg-elev/60 p-3 text-xs">
              <dt className="text-subtle">Type</dt><dd>{a.mimeType}</dd>
              <dt className="text-subtle">Size</dt><dd>{fmtBytes(a.sizeBytes)}</dd>
              <dt className="text-subtle">Dimensions</dt><dd>{a.width && a.height ? `${a.width}×${a.height} (${ratioLabel(a.width, a.height)})` : "—"}</dd>
              <dt className="text-subtle">Duration</dt><dd>{a.durationSec ? fmtDur(a.durationSec) : "—"}</dd>
              <dt className="text-subtle">Original file</dt><dd className="truncate">{a.originalName ?? "—"}</dd>
              <dt className="text-subtle">Used in</dt><dd>{a.usedIn} post{a.usedIn === 1 ? "" : "s"}</dd>
            </dl>
          </div>
        </div>
      )}
    </Dialog>
  );
}
