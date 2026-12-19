"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, Coins, Film, FlaskConical, Pencil, Repeat2, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import { useIntegrations } from "@/lib/client/hooks";
import type { Asset, Post } from "@/lib/client/types";
import { TONES, TONE_LABEL, type Tone } from "@/lib/ai/shared";
import { fmtDur } from "@/lib/platforms/validate";
import type { PlatformId } from "@/lib/platforms/meta";
import { cn, fmtUsd } from "@/lib/client/cn";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Callout, EmptyState, Switch } from "@/components/ui/misc";
import { MediaPicker } from "@/components/media/media-picker";
import { PlatformIcon } from "@/components/shared/platform-icon";

type Key = "TIKTOK" | "INSTAGRAM_REEL" | "FACEBOOK_VIDEO" | "YOUTUBE_SHORT" | "THREADS_TEXT" | "FACEBOOK_EDU";
type Variation = { key: Key; on: boolean; startSec: number; endSec: number; aspect: "original" | "9:16" | "1:1" | "4:5" | "16:9" };
const SPEC: Record<Key, { label: string; platform: PlatformId; video: boolean; maxSec?: number; defaultAspect: Variation["aspect"]; hint: string }> = {
  TIKTOK: { label: "TikTok short", platform: "TIKTOK", video: true, maxSec: 600, defaultAspect: "9:16", hint: "Vertical clip, sent as a TikTok draft for you to finish in-app" },
  INSTAGRAM_REEL: { label: "Instagram Reel", platform: "INSTAGRAM", video: true, maxSec: 900, defaultAspect: "9:16", hint: "Vertical Reel" },
  FACEBOOK_VIDEO: { label: "Facebook video", platform: "FACEBOOK_PAGE", video: true, defaultAspect: "original", hint: "Full or trimmed video for your Page" },
  YOUTUBE_SHORT: { label: "YouTube Short", platform: "YOUTUBE", video: true, maxSec: 180, defaultAspect: "9:16", hint: "≤ 3 min vertical, uploaded private by default" },
  THREADS_TEXT: { label: "Threads summary", platform: "THREADS", video: false, defaultAspect: "original", hint: "Text-only summary (≤ 500 chars)" },
  FACEBOOK_EDU: { label: "Facebook educational post", platform: "FACEBOOK_PAGE", video: false, defaultAspect: "original", hint: "Teaching post with key takeaways" },
};
type Estimate = { usd: number; maxUsd: number; demo: boolean; monthSpentUsd: number; monthLimitUsd: number };

export function Repurpose() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const { data: integ } = useIntegrations();
  const [source, setSource] = React.useState<Asset | null>(null);
  const [picker, setPicker] = React.useState(false);
  const [topic, setTopic] = React.useState("");
  const [tone, setTone] = React.useState<Tone>("EDUCATIONAL");
  const [language, setLanguage] = React.useState<"en" | "ms" | "mixed">("en");
  const [useAi, setUseAi] = React.useState(true);
  const [vars, setVars] = React.useState<Variation[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ variations: Post[]; warnings: string[]; ai: { demo: boolean; costUsd: number } } | null>(null);

  const preId = params.get("asset");
  const { data: pre } = useQuery({ queryKey: ["media", "one", preId], queryFn: async () => (await api<{ items: Asset[] }>("/api/media?type=VIDEO&take=200")).items.find((a) => a.id === preId) ?? null, enabled: Boolean(preId) });
  React.useEffect(() => { if (pre) choose(pre); }, [pre]); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(a: Asset) {
    setSource(a);
    setResult(null);
    if (!topic) setTopic(a.name);
    const dur = a.durationSec ?? 60;
    setVars((Object.keys(SPEC) as Key[]).map((k) => ({ key: k, on: true, startSec: 0, endSec: Math.min(dur, SPEC[k].maxSec ? Math.min(SPEC[k].maxSec!, 60) : dur), aspect: SPEC[k].defaultAspect })));
  }
  const platforms = [...new Set(vars.filter((v) => v.on).map((v) => SPEC[v.key].platform))];
  const { data: est } = useQuery({
    queryKey: ["ai-estimate", "repurpose", topic, tone, language, platforms.join(",")],
    queryFn: () => api<Estimate>("/api/ai/estimate", { body: { action: "caption", tone, language, platforms, topic: topic || "video", text: "" } }),
    enabled: Boolean(source) && useAi && platforms.length > 0,
  });

  const run = async () => {
    if (!source) return;
    setBusy(true);
    try {
      const r = await api<{ variations: Post[]; warnings: string[]; ai: { demo: boolean; costUsd: number } }>("/api/repurpose", {
        body: { assetId: source.id, topic, tone, language, useAi, variations: vars.filter((v) => v.on).map((v) => ({ key: v.key, startSec: v.startSec, endSec: SPEC[v.key].video ? v.endSec : undefined, aspect: v.aspect })) },
      });
      setResult(r);
      qc.invalidateQueries({ queryKey: ["posts"] });
      qc.invalidateQueries({ queryKey: ["media"] });
      toast.success(`${r.variations.length} draft variations created`, { description: "Review and approve each before scheduling." });
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  const approve = async (id: string) => {
    try { await api(`/api/posts/${id}/approve`, { method: "POST" }); setResult((r) => r && { ...r, variations: r.variations.map((p) => (p.id === id ? { ...p, approvedAt: new Date().toISOString() } : p)) }); toast.success("Approved"); } catch (e) { toast.error(errMsg(e)); }
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_1.15fr]">
      <div className="space-y-6">
        <Card>
          <CardHeader icon={<Film />} title="1. Source video" description="One long video becomes several platform-native drafts." action={<Button size="sm" variant="secondary" onClick={() => setPicker(true)}>{source ? "Change" : "Choose video"}</Button>} />
          <CardBody>
            {source ? (
              <div className="space-y-2">
                <video src={source.url} poster={source.posterUrl ?? undefined} controls playsInline className="max-h-80 w-full rounded-xl bg-black" />
                <div className="text-xs text-muted">{source.name} · {source.width}×{source.height} · {source.durationSec ? fmtDur(source.durationSec) : "unknown length"}</div>
              </div>
            ) : <EmptyState icon={<Film />} title="Choose a video" description="e.g. a 5-minute mental health explainer" action={<Button variant="primary" onClick={() => setPicker(true)}>Choose from library</Button>} />}
            {integ && !integ.ffmpeg && <Callout tone="warn" className="mt-3">ffmpeg is not installed on the server: clips will reuse the original video without trimming or reframing.</Callout>}
          </CardBody>
        </Card>
        <Card>
          <CardHeader icon={<Sparkles />} title="2. Captions" />
          <CardBody className="space-y-4">
            <Field label="What is the video about?" hint="key points help the AI">
              <Textarea rows={4} value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. 5 early signs of anxiety, why they happen, and two grounding techniques" />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Tone"><Select value={tone} onChange={(e) => setTone(e.target.value as Tone)}>{TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}</Select></Field>
              <Field label="Language"><Select value={language} onChange={(e) => setLanguage(e.target.value as "en")}><option value="en">English</option><option value="ms">Bahasa Melayu</option><option value="mixed">Mixed</option></Select></Field>
            </div>
            <label className="flex items-center justify-between gap-3 text-sm">
              <span>Write captions with AI<span className="block text-xs text-muted">Off = free labelled templates you edit yourself</span></span>
              <Switch checked={useAi} onCheckedChange={setUseAi} />
            </label>
            {useAi && est && (
              <div className="rounded-xl border border-border bg-bg-elev/60 p-3 text-xs">
                {est.demo ? <span className="flex items-center gap-2 text-fuchsia-200"><FlaskConical className="size-4" /> No AI key configured: offline templates are used ($0.00).</span>
                  : <span className="flex items-center gap-2"><Coins className="size-4 text-amber-300" /> One AI call ≈ <b className="font-mono">{fmtUsd(est.usd, 4)}</b> (max ≈ {fmtUsd(est.maxUsd, 4)}) · month {fmtUsd(est.monthSpentUsd)} / {fmtUsd(est.monthLimitUsd)}</span>}
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader icon={<Repeat2 />} title="3. Variations" description="Pick formats, trim ranges and framing. Everything is created as a draft that needs your approval." />
          <CardBody className="space-y-3">
            {!source && <div className="text-sm text-muted">Choose a source video first.</div>}
            {vars.map((v, i) => {
              const s = SPEC[v.key];
              const dur = source?.durationSec ?? 0;
              const tooLong = s.maxSec && v.endSec - v.startSec > s.maxSec;
              return (
                <motion.div key={v.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className={cn("rounded-xl border p-3 transition-colors", v.on ? "border-border-strong bg-surface/60" : "border-border opacity-60")}>
                  <div className="flex items-center gap-3">
                    <PlatformIcon platform={s.platform} />
                    <div className="min-w-0 flex-1"><div className="text-sm font-medium">{s.label}</div><div className="text-[11px] text-muted">{s.hint}</div></div>
                    <Switch checked={v.on} onCheckedChange={(on) => setVars((x) => x.map((y) => (y.key === v.key ? { ...y, on } : y)))} />
                  </div>
                  {v.on && s.video && (
                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <Field label="Start (s)"><Input type="number" min={0} max={dur} step={0.5} value={v.startSec} onChange={(e) => setVars((x) => x.map((y) => (y.key === v.key ? { ...y, startSec: Number(e.target.value) } : y)))} className="h-9" /></Field>
                      <Field label="End (s)"><Input type="number" min={0} max={dur} step={0.5} value={v.endSec} onChange={(e) => setVars((x) => x.map((y) => (y.key === v.key ? { ...y, endSec: Number(e.target.value) } : y)))} className="h-9" /></Field>
                      <Field label="Framing"><Select value={v.aspect} onChange={(e) => setVars((x) => x.map((y) => (y.key === v.key ? { ...y, aspect: e.target.value as Variation["aspect"] } : y)))} className="h-9"><option value="original">Original</option><option value="9:16">9:16 crop</option><option value="1:1">1:1 crop</option><option value="4:5">4:5 crop</option><option value="16:9">16:9</option></Select></Field>
                      {tooLong && <div className="col-span-3 text-[11px] text-amber-300">Longer than {fmtDur(s.maxSec!)} – it will be cut to the platform maximum.</div>}
                    </div>
                  )}
                </motion.div>
              );
            })}
            {source && (
              <Button variant="primary" size="lg" className="w-full" loading={busy} disabled={!vars.some((v) => v.on)} onClick={run}>
                <Repeat2 /> Create {vars.filter((v) => v.on).length} draft variations {useAi && est && !est.demo ? `· ≈ ${fmtUsd(est.usd, 4)}` : ""}
              </Button>
            )}
            {busy && <div className="text-center text-xs text-muted">Cutting clips and writing captions… this can take a minute for long videos.</div>}
          </CardBody>
        </Card>

        <AnimatePresence>
          {result && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <Card>
                <CardHeader icon={<ShieldCheck />} title="Review & approve" description="Nothing is published until you approve and schedule each variation." action={<Button asChild size="sm" variant="ghost"><Link href="/drafts">All drafts <ArrowRight /></Link></Button>} />
                <CardBody className="space-y-2">
                  {result.ai.demo && <Callout tone="demo" icon={<FlaskConical />}>Captions are offline templates (not AI). Edit them before publishing.</Callout>}
                  {!result.ai.demo && <div className="text-xs text-muted">AI cost: {fmtUsd(result.ai.costUsd, 4)}</div>}
                  {result.warnings.map((w) => <Callout key={w} tone="warn">{w}</Callout>)}
                  {result.variations.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 rounded-xl border border-border bg-surface/50 p-3">
                      <PlatformIcon platform={p.platforms[0]?.platform as PlatformId} />
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{p.title}</div><div className="line-clamp-1 text-xs text-muted">{p.caption}</div></div>
                      {p.approvedAt ? <span className="text-xs text-emerald-300">Approved</span> : <Button size="sm" variant="secondary" onClick={() => approve(p.id)}><ShieldCheck /> Approve</Button>}
                      <Button asChild size="sm" variant="ghost"><Link href={`/create?id=${p.id}`}><Pencil /> Review</Link></Button>
                    </div>
                  ))}
                </CardBody>
              </Card>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      <MediaPicker open={picker} onOpenChange={setPicker} multiple={false} type="VIDEO" title="Choose source video" onPick={(a) => a[0] && choose(a[0])} />
    </div>
  );
}
