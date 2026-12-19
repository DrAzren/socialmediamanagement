"use client";
import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Coins, FlaskConical, Languages, Loader2, Sparkles, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import { AI_ACTIONS, TONES, TONE_LABEL, type AIAction, type AIResult, type AIVariant, type Tone } from "@/lib/ai/shared";
import { PLATFORMS, PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Callout } from "@/components/ui/misc";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { cn, fmtUsd } from "@/lib/client/cn";

type Estimate = { usd: number; maxUsd: number; inputTokens: number; outputTokens: number; model: string; demo: boolean; monthSpentUsd: number; monthLimitUsd: number; remainingUsd: number };
type Style = { id: string; name: string; tone: string; instructions: string; isDefault: boolean };

export type ApplyTarget = PlatformId | "MASTER";
export type ApplyField = "title" | "caption" | "description" | "hashtags" | "hook" | "cta";

export function AIAssistant({ open, onOpenChange, platforms, text, topic, mediaContext, defaultTone, defaultLanguage, onApply, initialAction = "caption" }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  platforms: PlatformId[];
  text: string;
  topic?: string;
  mediaContext?: string;
  defaultTone?: string;
  defaultLanguage?: string;
  onApply: (target: ApplyTarget, field: ApplyField, value: string | string[]) => void;
  initialAction?: AIAction;
}) {
  const [action, setAction] = React.useState<AIAction>(initialAction);
  const [tone, setTone] = React.useState<Tone>((TONES as readonly string[]).includes(defaultTone ?? "") ? (defaultTone as Tone) : "EDUCATIONAL");
  const [language, setLanguage] = React.useState<"en" | "ms" | "mixed">((["en", "ms", "mixed"].includes(defaultLanguage ?? "") ? defaultLanguage : "en") as "en");
  const [styleId, setStyleId] = React.useState("");
  const [input, setInput] = React.useState("");
  const [result, setResult] = React.useState<AIResult | null>(null);
  const [applied, setApplied] = React.useState<Set<string>>(new Set());

  React.useEffect(() => {
    if (open) { setInput(text || topic || ""); setResult(null); setApplied(new Set()); setAction(initialAction); }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: styles } = useQuery({ queryKey: ["ai-styles"], queryFn: () => api<{ items: Style[] }>("/api/ai/styles"), enabled: open });
  React.useEffect(() => { if (styles && !styleId) setStyleId(styles.items.find((s) => s.isDefault)?.id ?? ""); }, [styles, styleId]);

  const usesText = ["rewrite", "shorten", "expand", "translate_ms_en", "translate_en_ms", "adapt"].includes(action);
  const targets = action === "youtube_title" ? (["YOUTUBE"] as PlatformId[]) : platforms.length ? platforms : (["INSTAGRAM"] as PlatformId[]);
  const targetsKey = targets.join(",");
  const body = React.useMemo(() => ({
    action, tone, language, styleId: styleId || undefined,
    platforms: targets,
    topic: usesText ? (topic ?? "") : input,
    text: usesText ? input : text,
    mediaContext: mediaContext || undefined,
    count: 1,
  }), [action, tone, language, styleId, targetsKey, input, text, topic, mediaContext, usesText]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: est, isFetching: estimating } = useQuery({
    queryKey: ["ai-estimate", body],
    queryFn: () => api<Estimate>("/api/ai/estimate", { body }),
    enabled: open && input.trim().length > 0,
    placeholderData: (p) => p,
  });

  const gen = useMutation({
    mutationFn: () => api<AIResult>("/api/ai/generate", { body }),
    onSuccess: (r) => { setResult(r); setApplied(new Set()); if (!r.demo) toast.success(`Generated · cost ${fmtUsd(r.costUsd, 4)}`); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const overBudget = est && !est.demo && est.monthSpentUsd + est.usd > est.monthLimitUsd;

  const apply = (v: AIVariant, i: number, field: ApplyField) => {
    const target: ApplyTarget = (PLATFORMS as readonly string[]).includes(v.platform) && platforms.includes(v.platform as PlatformId) ? (v.platform as PlatformId) : "MASTER";
    const value = field === "hashtags" ? v.hashtags : v[field];
    if (!value || (Array.isArray(value) && !value.length)) return;
    onApply(target, field, value);
    setApplied((s) => new Set(s).add(`${i}:${field}`));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} size="lg" title={<span className="flex items-center gap-2"><Sparkles className="size-4 text-violet-300" /> AI caption assistant</span>} description="Platform-specific writing. You always see the cost before anything is generated.">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {AI_ACTIONS.map((a) => (
            <button key={a.id} onClick={() => setAction(a.id)} className={cn("rounded-full border px-3 py-1 text-xs transition-colors ring-focus", action === a.id ? "border-violet-400/50 bg-violet-500/20 text-violet-100" : "border-border text-muted hover:border-border-strong hover:text-fg")}>
              {a.id.startsWith("translate") && <Languages className="mr-1 inline size-3" />}{a.label}
            </button>
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Tone">
            <Select value={tone} onChange={(e) => setTone(e.target.value as Tone)}>{TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}</Select>
          </Field>
          <Field label="Language">
            <Select value={language} onChange={(e) => setLanguage(e.target.value as "en")} disabled={action.startsWith("translate")}>
              <option value="en">English</option><option value="ms">Bahasa Melayu</option><option value="mixed">Mixed (Manglish)</option>
            </Select>
          </Field>
          <Field label="Writing style">
            <Select value={styleId} onChange={(e) => setStyleId(e.target.value)}>
              <option value="">None</option>
              {styles?.items.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={usesText ? "Text to transform" : "Topic, key points or draft"} hint={`${input.length} chars`}>
          <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={4} placeholder={usesText ? "Paste or write the text…" : "e.g. 3 signs of burnout and one small habit that helps, for working adults in KL"} />
        </Field>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          Writing for:
          {targets.map((p) => <span key={p} className="flex items-center gap-1"><PlatformIcon platform={p} size="xs" />{PLATFORM_META[p].short}</span>)}
        </div>

        {/* Cost panel */}
        <div className="rounded-xl border border-border bg-bg-elev/60 p-3">
          {!est && <div className="text-xs text-muted">{input.trim() ? "Calculating cost…" : "Enter some text to see the cost estimate."}</div>}
          {est?.demo && (
            <div className="flex items-start gap-2 text-xs text-fuchsia-200"><FlaskConical className="mt-0.5 size-4 shrink-0" /><div><b>Offline demo mode – $0.00.</b> No ANTHROPIC_API_KEY is configured, so results come from labelled offline templates, not AI. Add a key in your environment to enable real AI writing.</div></div>
          )}
          {est && !est.demo && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
              <span className="flex items-center gap-1.5"><Coins className="size-4 text-amber-300" /> Estimated <b className="font-mono text-fg">{fmtUsd(est.usd, 4)}</b> <span className="text-subtle">(max ≈ {fmtUsd(est.maxUsd, 4)})</span></span>
              <span className="text-muted">≈ {est.inputTokens.toLocaleString()} in / {est.outputTokens.toLocaleString()} out tokens · {est.model}</span>
              <span className="text-muted">This month: {fmtUsd(est.monthSpentUsd)} of {fmtUsd(est.monthLimitUsd)}</span>
              {estimating && <Loader2 className="size-3 animate-spin" />}
            </div>
          )}
          {overBudget && <div className="mt-2 text-xs text-rose-300">This would exceed your monthly AI budget. Raise it in Settings to continue.</div>}
        </div>

        <div className="flex justify-end">
          <Button variant="primary" onClick={() => gen.mutate()} loading={gen.isPending} disabled={!input.trim() || !est || Boolean(overBudget)}>
            <Wand2 /> {est?.demo ? "Generate (offline demo · $0)" : est ? `Generate · ≈ ${fmtUsd(est.usd, 4)}` : "Generate"}
          </Button>
        </div>

        <AnimatePresence>
          {result && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
              {result.demo && <Callout tone="demo" icon={<FlaskConical />} title="Demo output">Offline template, not AI-written. Edit before publishing.</Callout>}
              {result.notes && <div className="text-xs text-muted">{result.notes}</div>}
              {result.variants.map((v, i) => {
                const known = (PLATFORMS as readonly string[]).includes(v.platform);
                return (
                  <motion.div key={i} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }} className="rounded-xl border border-border bg-surface/60 p-4">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {known ? <PlatformIcon platform={v.platform as PlatformId} size="sm" /> : <Badge>General</Badge>}
                        {known ? PLATFORM_META[v.platform as PlatformId].name : "All platforms"}
                      </div>
                      <Button size="sm" variant="secondary" onClick={() => (["title", "caption", "description", "hashtags", "cta"] as ApplyField[]).forEach((f) => apply(v, i, f))}>Apply all</Button>
                    </div>
                    <div className="space-y-2.5">
                      {(["hook", "title", "caption", "description", "cta"] as const).map((f) => v[f] ? (
                        <VariantField key={f} label={f === "hook" ? "Hook" : f === "cta" ? "CTA" : f[0].toUpperCase() + f.slice(1)} value={v[f]} applied={applied.has(`${i}:${f}`)} onApply={() => apply(v, i, f)} applyLabel={f === "hook" ? "Prepend" : "Use"} />
                      ) : null)}
                      {v.hashtags.length > 0 && <VariantField label="Hashtags" value={v.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" ")} applied={applied.has(`${i}:hashtags`)} onApply={() => apply(v, i, "hashtags")} applyLabel="Use" />}
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Dialog>
  );
}

function VariantField({ label, value, onApply, applied, applyLabel }: { label: string; value: string; onApply: () => void; applied: boolean; applyLabel: string }) {
  return (
    <div className="group rounded-lg bg-bg-elev/60 p-2.5">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-subtle">{label}</span>
        <button onClick={onApply} className={cn("flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors", applied ? "bg-emerald-500/15 text-emerald-300" : "bg-violet-500/15 text-violet-200 hover:bg-violet-500/25")}>
          {applied ? <><Check className="size-3" /> Applied</> : applyLabel}
        </button>
      </div>
      <div className="whitespace-pre-wrap text-[13px] leading-relaxed">{value}</div>
    </div>
  );
}
