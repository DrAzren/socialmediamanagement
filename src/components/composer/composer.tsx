"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion, Reorder } from "framer-motion";
import { AlertCircle, CalendarClock, CheckCircle2, ChevronDown, Clock, Eye, FolderOpen, GripVertical, Hash, Loader2, MapPin, Megaphone, MessageSquare, Rocket, Save, Sparkles, Type, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, errMsg } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import type { Asset, Post } from "@/lib/client/types";
import { CONTENT_TYPES, PLATFORMS, PLATFORM_META, type ContentTypeId, type PlatformId } from "@/lib/platforms/meta";
import { fmtDur, ratioLabel } from "@/lib/platforms/validate";
import { fmtMY, fromMYLocal, toMYLocal } from "@/lib/time";
import { cn, fmtBytes } from "@/lib/client/cn";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Callout, Skeleton, Tip } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/badge";
import { PageHeader } from "@/components/shared/page-header";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { Dropzone } from "@/components/media/dropzone";
import { MediaPicker } from "@/components/media/media-picker";
import { HashtagInput } from "./hashtag-input";
import { PlatformEditor, IssueList, type Account } from "./platform-editor";
import { PreviewSwitcher, type PreviewData } from "./previews";
import { AIAssistant, type ApplyField, type ApplyTarget } from "./ai-assistant";
import { effective, finalText, fromPost, initialState, issuesFor, reducer, toInput } from "./state";
import type { AIAction } from "@/lib/ai/shared";

export function Composer() {
  const params = useSearchParams();
  const editId = params.get("id");
  const { data: me } = useMe();
  const { data: existing, isLoading } = useQuery({ queryKey: ["post", editId], queryFn: () => api<Post>(`/api/posts/${editId}`), enabled: Boolean(editId) });
  const { data: preMedia } = useQuery({
    queryKey: ["media-preselect", params.get("media")],
    queryFn: async () => (await api<{ items: Asset[] }>(`/api/media?take=200`)).items.filter((a) => params.get("media")!.split(",").includes(a.id)),
    enabled: Boolean(params.get("media")),
  });

  if (editId && (isLoading || !existing)) return <div className="space-y-4"><Skeleton className="h-12 w-72" /><Skeleton className="h-[600px]" /></div>;
  if (!me) return <div className="space-y-4"><Skeleton className="h-12 w-72" /><Skeleton className="h-[600px]" /></div>;
  if (params.get("media") && !preMedia) return <div className="space-y-4"><Skeleton className="h-12 w-72" /><Skeleton className="h-[600px]" /></div>;

  const date = params.get("date");
  const init = existing ? fromPost(existing) : (() => {
    const s = initialState({ platforms: me.settings?.defaultPlatforms, scheduledLocal: date ? `${date}T${params.get("time") ?? "09:00"}` : "" });
    return preMedia?.length ? reducer(s, { type: "media", media: preMedia }) : s;
  })();
  return <ComposerInner key={existing?.id ?? "new"} init={{ ...init, dirty: false }} defaultTone={me.settings?.defaultTone} defaultLanguage={me.settings?.defaultLanguage} brand={{ name: me.settings?.brandName || me.name || "Azren", handle: me.settings?.brandHandle || (me.name ?? "azren").toLowerCase().replace(/\s+/g, "") }} />;
}

function ComposerInner({ init, defaultTone, defaultLanguage, brand }: { init: ReturnType<typeof initialState>; defaultTone?: string; defaultLanguage?: string; brand: { name: string; handle: string } }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [s, dispatch] = React.useReducer(reducer, init);
  const [tab, setTab] = React.useState<PlatformId | null>(init.platforms[0] ?? null);
  const [preview, setPreview] = React.useState<PlatformId | null>(init.platforms[0] ?? null);
  const [picker, setPicker] = React.useState(false);
  const [ai, setAi] = React.useState<{ open: boolean; action: AIAction }>({ open: false, action: "caption" });
  const [busy, setBusy] = React.useState<null | "save" | "schedule" | "publish">(null);
  const { data: accountsData } = useQuery({ queryKey: ["accounts"], queryFn: () => api<{ items: Account[] }>("/api/accounts") });
  const accounts = accountsData?.items ?? [];

  React.useEffect(() => {
    if (!s.platforms.length) { setTab(null); setPreview(null); return; }
    if (!tab || !s.platforms.includes(tab)) setTab(s.platforms[0]);
    if (!preview || !s.platforms.includes(preview)) setPreview(s.platforms[0]);
  }, [s.platforms]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (s.dirty) e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [s.dirty]);

  const issues = React.useMemo(() => Object.fromEntries(s.platforms.map((p) => [p, issuesFor(s, p)])) as Record<PlatformId, ReturnType<typeof issuesFor>>, [s]);
  const errorCount = s.platforms.reduce((n, p) => n + issues[p].filter((i) => i.level === "error").length, 0);
  const anyLocked = Object.values(s.locked).some(Boolean);

  const renderPreview = (p: PlatformId): PreviewData => {
    const e = effective(s, p);
    const acc = accounts.find((a) => a.id === s.overrides[p].accountId);
    return {
      platform: p,
      text: finalText(s, p),
      title: e.title,
      media: s.media,
      thumbnailUrl: s.overrides[p].thumbnailUrl,
      firstComment: e.firstComment,
      location: s.location,
      name: acc?.name ?? brand.name,
      handle: acc?.username ?? brand.handle,
      avatarUrl: acc?.avatarUrl,
      contentType: s.contentType,
    };
  };

  const applyAI = (target: ApplyTarget, field: ApplyField, value: string | string[]) => {
    if (target === "MASTER") {
      if (field === "hook") dispatch({ type: "set", patch: { caption: `${value}\n\n${s.caption}`.trim() } });
      else if (field === "cta") dispatch({ type: "set", patch: { cta: value as string } });
      else dispatch({ type: "set", patch: { [field]: value } as Partial<typeof s> });
      return;
    }
    if (s.overrides[target].synced) dispatch({ type: "customize", platform: target });
    if (field === "cta") { dispatch({ type: "set", patch: { cta: value as string } }); return; }
    const e = effective(s, target);
    const patch = field === "hook" ? { caption: `${value}\n\n${e.caption}`.trim() } : target === "YOUTUBE" && field === "caption" ? { description: value as string } : { [field]: value };
    dispatch({ type: "override", platform: target, patch });
    setTab(target);
  };

  const persist = async (): Promise<Post> => {
    const input = toInput(s);
    const post = s.id ? await api<Post>(`/api/posts/${s.id}`, { method: "PATCH", body: input }) : await api<Post>("/api/posts", { body: input });
    dispatch({ type: "saved", id: post.id, status: post.status });
    qc.invalidateQueries({ queryKey: ["post", post.id] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    if (!s.id) window.history.replaceState(null, "", `/create?id=${post.id}`);
    return post;
  };

  const preflight = () => {
    if (!s.platforms.length) { toast.error("Select at least one platform."); return false; }
    if (errorCount) {
      const p = s.platforms.find((x) => issues[x].some((i) => i.level === "error"))!;
      setTab(p);
      toast.error(`Fix ${errorCount} issue${errorCount > 1 ? "s" : ""} before publishing`, { description: `${PLATFORM_META[p].name}: ${issues[p].find((i) => i.level === "error")?.message}` });
      return false;
    }
    if (s.platforms.includes("TIKTOK") && (s.overrides.TIKTOK.settings.mode ?? "DIRECT") === "DIRECT" && !s.locked.TIKTOK && !s.overrides.TIKTOK.settings.consent) {
      setTab("TIKTOK");
      toast.error("TikTok: please confirm the Music Usage Confirmation before posting.");
      return false;
    }
    return true;
  };

  const save = async () => {
    setBusy("save");
    try { await persist(); toast.success("Draft saved"); } catch (e) { toast.error(errMsg(e)); } finally { setBusy(null); }
  };
  const schedule = async () => {
    if (!s.scheduledLocal) { toast.error("Pick a date and time (Malaysia time)."); return; }
    const when = fromMYLocal(s.scheduledLocal);
    if (when.getTime() < Date.now() + 30_000) { toast.error("That time has already passed. Use Publish now instead."); return; }
    if (!preflight()) return;
    setBusy("schedule");
    try {
      const post = await persist();
      await api(`/api/posts/${post.id}/schedule`, { body: { scheduledAt: when.toISOString() } });
      toast.success(`Scheduled for ${fmtMY(when, "EEE d MMM, h:mm a")} MYT`);
      qc.invalidateQueries({ queryKey: ["calendar"] });
      router.push(`/posts/${post.id}`);
    } catch (e) { handleErr(e); } finally { setBusy(null); }
  };
  const publishNow = async () => {
    if (!preflight()) return;
    setBusy("publish");
    try {
      const post = await persist();
      await api(`/api/posts/${post.id}/publish`, { method: "POST" });
      toast.success("Publishing started", { description: "Track live status on the post page." });
      router.push(`/posts/${post.id}`);
    } catch (e) { handleErr(e); } finally { setBusy(null); }
  };
  const handleErr = (e: unknown) => {
    if (e instanceof ApiError && e.details && typeof e.details === "object") {
      const det = e.details as Record<string, { message: string }[]>;
      const first = Object.entries(det).find(([, v]) => Array.isArray(v) && v.length);
      toast.error(e.message, { description: first ? `${PLATFORM_META[first[0] as PlatformId]?.name ?? first[0]}: ${first[1][0].message}` : undefined });
    } else toast.error(errMsg(e));
  };

  const mediaContext = s.media.map((m) => `${m.type.toLowerCase()} "${m.name}"${m.durationSec ? ` ${Math.round(m.durationSec)}s` : ""}${m.width && m.height ? ` ${ratioLabel(m.width, m.height)}` : ""}`).join(", ");

  return (
    <div>
      <PageHeader
        eyebrow={s.id ? "Edit post" : "Universal composer"}
        title={<span className="flex items-center gap-3">{s.id ? (s.title || "Edit post") : "Create post"} {s.id && <StatusBadge status={s.status} />}</span>}
        description="Write once, tailor each platform, preview live, then schedule in Malaysia time."
        actions={<>
          {s.id && <Button asChild variant="ghost"><Link href={`/posts/${s.id}`}><Eye /> Status & logs</Link></Button>}
          <Button variant="secondary" onClick={() => setAi({ open: true, action: "caption" })}><Sparkles className="text-violet-300" /> AI assistant</Button>
          <Button variant="secondary" onClick={save} loading={busy === "save"} disabled={Boolean(busy)}><Save /> Save draft</Button>
        </>}
      />

      {anyLocked && <Callout tone="info" className="mb-4" title="Some platforms are already live or processing">Those targets are read-only. You can still edit and schedule the remaining platforms.</Callout>}

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-7">
          {/* MEDIA */}
          <Card>
            <CardHeader icon={<FolderOpen />} title="Media" description="Images, carousels or one video. The same media goes to every selected platform."
              action={<div className="flex items-center gap-2">
                <Select aria-label="Content type" value={s.contentType} onChange={(e) => dispatch({ type: "set", patch: { contentType: e.target.value as ContentTypeId, contentTypeAuto: false } })} className="h-8 w-auto text-xs">
                  {CONTENT_TYPES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </Select>
                <Button size="sm" variant="secondary" onClick={() => setPicker(true)}><FolderOpen /> Library</Button>
              </div>} />
            <CardBody className="space-y-3">
              {s.media.length > 0 && (
                <Reorder.Group axis="x" values={s.media} onReorder={(m) => dispatch({ type: "media", media: m })} className="flex gap-3 overflow-x-auto pb-1">
                  {s.media.map((m, i) => (
                    <Reorder.Item key={m.id} value={m} className="group relative w-36 shrink-0 cursor-grab overflow-hidden rounded-xl bg-surface-3 ring-1 ring-border active:cursor-grabbing" whileDrag={{ scale: 1.04, zIndex: 10 }}>
                      {m.posterUrl ? <img src={m.posterUrl} alt={m.name} className="pointer-events-none aspect-square w-full object-cover" /> : <div className="aspect-square" />} {/* eslint-disable-line @next/next/no-img-element */}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-2 pt-6 text-[10px] leading-tight text-white/80">
                        <div className="truncate font-medium text-white">{m.name}</div>
                        {m.width && m.height ? `${m.width}×${m.height} · ${ratioLabel(m.width, m.height)}` : ""}{m.durationSec ? ` · ${fmtDur(m.durationSec)}` : ""} · {fmtBytes(m.sizeBytes)}
                      </div>
                      <span className="absolute left-1.5 top-1.5 grid size-5 place-items-center rounded-md bg-black/70 text-[10px] font-semibold">{i + 1}</span>
                      <GripVertical className="absolute right-8 top-1.5 size-4 text-white/60 opacity-0 group-hover:opacity-100" />
                      <button aria-label={`Remove ${m.name}`} onClick={() => dispatch({ type: "media", media: s.media.filter((x) => x.id !== m.id) })} className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-md bg-black/70 text-white/80 hover:bg-rose-500"><X className="size-3" /></button>
                    </Reorder.Item>
                  ))}
                </Reorder.Group>
              )}
              <Dropzone compact={s.media.length > 0} onUploaded={(assets) => dispatch({ type: "media", media: [...s.media, ...assets].slice(0, 20) })} />
            </CardBody>
          </Card>

          {/* MAIN CONTENT */}
          <Card>
            <CardHeader icon={<Type />} title="Main content" description="Shared by every platform that stays synced. Customize a platform below to diverge."
              action={<div className="flex gap-1.5">
                <Tip content="Generate captions"><Button size="icon-sm" variant="ghost" onClick={() => setAi({ open: true, action: "caption" })} aria-label="Generate captions"><Wand2 /></Button></Tip>
                <Tip content="Generate hashtags"><Button size="icon-sm" variant="ghost" onClick={() => setAi({ open: true, action: "hashtags" })} aria-label="Generate hashtags"><Hash /></Button></Tip>
              </div>} />
            <CardBody className="space-y-4">
              <Field label="Title" hint="Used for YouTube and internal reference">
                <Input value={s.title} onChange={(e) => dispatch({ type: "set", patch: { title: e.target.value } })} placeholder="e.g. 3 signs you're burning out" />
              </Field>
              <Field label="Caption" hint={`${[...s.caption].length.toLocaleString()} chars`}>
                <Textarea value={s.caption} onChange={(e) => dispatch({ type: "set", patch: { caption: e.target.value } })} rows={7} placeholder="Write your caption… use the AI assistant for platform-specific versions." />
              </Field>
              <div className="flex flex-wrap gap-1.5">
                {([["hook", "Hook"], ["rewrite", "Rewrite"], ["shorten", "Shorten"], ["expand", "Expand"], ["translate_en_ms", "EN → BM"], ["translate_ms_en", "BM → EN"], ["adapt", "Adapt per platform"]] as [AIAction, string][]).map(([a, l]) => (
                  <button key={a} onClick={() => setAi({ open: true, action: a })} className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-violet-400/40 hover:text-violet-100"><Sparkles className="mr-1 inline size-3 text-violet-300" />{l}</button>
                ))}
              </div>
              <Field label="Description" hint="YouTube description and long-form platforms">
                <Textarea value={s.description} onChange={(e) => dispatch({ type: "set", patch: { description: e.target.value } })} rows={3} placeholder="Optional longer description" />
              </Field>
              <Field label="Hashtags"><HashtagInput value={s.hashtags} onChange={(v) => dispatch({ type: "set", patch: { hashtags: v } })} /></Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={<span className="flex items-center gap-1"><Megaphone className="size-3" /> Call to action</span>}>
                  <Input value={s.cta} onChange={(e) => dispatch({ type: "set", patch: { cta: e.target.value } })} placeholder="e.g. Save this for later 💜" />
                </Field>
                <Field label={<span className="flex items-center gap-1"><MapPin className="size-3" /> Location</span>} hint="shown in previews">
                  <Input value={s.location} onChange={(e) => dispatch({ type: "set", patch: { location: e.target.value } })} placeholder="Kuala Lumpur, Malaysia" />
                </Field>
              </div>
              <Field label={<span className="flex items-center gap-1"><MessageSquare className="size-3" /> First comment</span>} hint="Facebook Page, Instagram, Threads">
                <Textarea value={s.firstComment} onChange={(e) => dispatch({ type: "set", patch: { firstComment: e.target.value } })} rows={2} placeholder="Optional – posted right after publishing where supported" />
              </Field>
            </CardBody>
          </Card>

          {/* PLATFORMS */}
          <Card>
            <CardHeader icon={<Rocket />} title="Platforms" description="Select where to publish. Each platform has its own editor, settings and validation." />
            <CardBody className="space-y-5">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {PLATFORMS.map((p) => {
                  const on = s.platforms.includes(p);
                  const iss = on ? issues[p] : [];
                  const errs = iss.filter((i) => i.level === "error").length;
                  const warns = iss.filter((i) => i.level === "warning").length;
                  return (
                    <motion.button key={p} type="button" whileTap={{ scale: 0.97 }} onClick={() => dispatch({ type: "togglePlatform", platform: p })} disabled={Boolean(s.locked[p])}
                      className={cn("relative flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all ring-focus", on ? "border-violet-400/50 bg-violet-500/10" : "border-border hover:border-border-strong hover:bg-white/[0.02]")}>
                      <PlatformIcon platform={p} size="md" className={cn(!on && "opacity-50 grayscale")} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-medium">{PLATFORM_META[p].name}</div>
                        <div className="text-[10.5px] text-muted">{PLATFORM_META[p].publishing === "manual" ? "Manual task" : accounts.some((a) => a.platform === p && a.status === "CONNECTED") ? "Connected" : "Not connected"}</div>
                      </div>
                      {on && (errs ? <span className="grid size-5 place-items-center rounded-full bg-rose-500/20 text-[10px] font-semibold text-rose-200">{errs}</span> : warns ? <span className="grid size-5 place-items-center rounded-full bg-amber-500/20 text-[10px] font-semibold text-amber-200">{warns}</span> : <CheckCircle2 className="size-4 text-emerald-400" />)}
                    </motion.button>
                  );
                })}
              </div>

              {s.platforms.length > 0 && tab && (
                <div>
                  <div className="mb-4 flex gap-1 overflow-x-auto border-b border-border">
                    {s.platforms.map((p) => (
                      <button key={p} onClick={() => { setTab(p); setPreview(p); }} className={cn("relative flex shrink-0 items-center gap-1.5 px-3 pb-2.5 pt-1 text-xs font-medium transition-colors", tab === p ? "text-fg" : "text-muted hover:text-fg")}>
                        <PlatformIcon platform={p} size="xs" /> {PLATFORM_META[p].short}
                        {!s.overrides[p].synced && <span className="size-1.5 rounded-full bg-cyan-300" title="Customized" />}
                        {tab === p && <motion.span layoutId="ptab" className="absolute inset-x-1 -bottom-px h-0.5 rounded-full bg-gradient-to-r from-violet-400 to-cyan-300" />}
                      </button>
                    ))}
                  </div>
                  <AnimatePresence mode="wait">
                    <motion.div key={tab} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.2 }}>
                      <PlatformEditor s={s} dispatch={dispatch} platform={tab} accounts={accounts} issues={issues[tab] ?? []} />
                    </motion.div>
                  </AnimatePresence>
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        {/* RIGHT COLUMN */}
        <div className="xl:col-span-5">
          <div className="space-y-6 xl:sticky xl:top-24">
            <Card>
              <CardHeader icon={<Eye />} title="Live preview" description="Approximation of how each platform will display your post" />
              <CardBody>
                <div className="max-h-[620px] overflow-y-auto pr-1">
                  <PreviewSwitcher platforms={s.platforms} active={preview} onChange={(p) => { setPreview(p); setTab(p); }} render={renderPreview} />
                </div>
              </CardBody>
            </Card>
            <SchedulePanel s={s} dispatch={dispatch} errorCount={errorCount} busy={busy} onSave={save} onSchedule={schedule} onPublish={publishNow} issues={issues} onJump={(p) => { setTab(p); setPreview(p); }} />
          </div>
        </div>
      </div>

      <MediaPicker open={picker} onOpenChange={setPicker} onPick={(assets) => dispatch({ type: "media", media: [...s.media, ...assets.filter((a) => !s.media.some((m) => m.id === a.id))].slice(0, 20) })} />
      <AIAssistant open={ai.open} initialAction={ai.action} onOpenChange={(o) => setAi((x) => ({ ...x, open: o }))} platforms={s.platforms} text={s.caption} topic={s.title} mediaContext={mediaContext} defaultTone={defaultTone} defaultLanguage={defaultLanguage} onApply={applyAI} />
    </div>
  );
}

function SchedulePanel({ s, dispatch, errorCount, busy, onSave, onSchedule, onPublish, issues, onJump }: {
  s: ReturnType<typeof initialState>;
  dispatch: React.Dispatch<Parameters<typeof reducer>[1]>;
  errorCount: number;
  busy: null | "save" | "schedule" | "publish";
  onSave: () => void;
  onSchedule: () => void;
  onPublish: () => void;
  issues: Record<PlatformId, ReturnType<typeof issuesFor>>;
  onJump: (p: PlatformId) => void;
}) {
  const [showIssues, setShowIssues] = React.useState(false);
  const quick = (h: number, addDays = 0) => {
    const d = new Date(Date.now() + addDays * 86400000);
    const local = toMYLocal(d).slice(0, 10) + `T${String(h).padStart(2, "0")}:00`;
    dispatch({ type: "set", patch: { scheduledLocal: local } });
  };
  const when = s.scheduledLocal ? fromMYLocal(s.scheduledLocal) : null;
  const past = when ? when.getTime() < Date.now() : false;
  const manual = s.platforms.filter((p) => PLATFORM_META[p].publishing === "manual");
  return (
    <Card className="overflow-hidden">
      <div className="h-1 bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-400" />
      <CardHeader icon={<CalendarClock />} title="Schedule & publish" description="All times are Malaysia time (MYT, UTC+8)" />
      <CardBody className="space-y-4">
        <div>
          <Input type="datetime-local" value={s.scheduledLocal} onChange={(e) => dispatch({ type: "set", patch: { scheduledLocal: e.target.value } })} aria-label="Publish date and time (Malaysia)" />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {[["Today 8 PM", 20, 0], ["Tomorrow 9 AM", 9, 1], ["Tomorrow 1 PM", 13, 1], ["Tomorrow 8 PM", 20, 1]].map(([l, h, d]) => (
              <button key={l as string} onClick={() => quick(h as number, d as number)} className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted hover:border-border-strong hover:text-fg"><Clock className="mr-1 inline size-3" />{l}</button>
            ))}
          </div>
          {when && <div className={cn("mt-2 text-xs", past ? "text-rose-300" : "text-muted")}>{past ? "This time is in the past." : `Goes out ${fmtMY(when, "EEEE, d MMMM yyyy 'at' h:mm a")} MYT`}</div>}
        </div>

        <div className="rounded-xl border border-border bg-bg-elev/60 p-3">
          <button className="flex w-full items-center justify-between text-xs" onClick={() => setShowIssues((v) => !v)}>
            <span className="flex items-center gap-2">
              {errorCount ? <AlertCircle className="size-4 text-rose-300" /> : <CheckCircle2 className="size-4 text-emerald-400" />}
              {s.platforms.length === 0 ? "No platforms selected" : errorCount ? `${errorCount} issue${errorCount > 1 ? "s" : ""} to fix` : `Ready for ${s.platforms.length} platform${s.platforms.length > 1 ? "s" : ""}`}
            </span>
            <ChevronDown className={cn("size-4 text-muted transition-transform", showIssues && "rotate-180")} />
          </button>
          <AnimatePresence>
            {showIssues && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="mt-3 space-y-3">
                  {s.platforms.map((p) => (
                    <div key={p}>
                      <button className="mb-1.5 flex items-center gap-1.5 text-xs font-medium hover:underline" onClick={() => onJump(p)}><PlatformIcon platform={p} size="xs" /> {PLATFORM_META[p].name}</button>
                      {issues[p].length ? <IssueList issues={issues[p]} /> : <div className="text-[11px] text-emerald-300/80">All checks passed</div>}
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {manual.length > 0 && <div className="text-[11px] text-orange-200/80">{manual.map((p) => PLATFORM_META[p].name).join(", ")}: a manual publishing task with downloadable media and copy-ready caption will be created at publish time.</div>}

        <div className="grid gap-2 sm:grid-cols-2">
          <Button variant="primary" size="lg" onClick={onSchedule} loading={busy === "schedule"} disabled={Boolean(busy) || !s.scheduledLocal}><CalendarClock /> Schedule</Button>
          <Button variant="cyan" size="lg" onClick={onPublish} loading={busy === "publish"} disabled={Boolean(busy)}><Rocket /> Publish now</Button>
        </div>
        <Button variant="ghost" className="w-full" onClick={onSave} disabled={Boolean(busy)}>{busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save as draft</Button>
      </CardBody>
    </Card>
  );
}
