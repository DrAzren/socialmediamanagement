"use client";
import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, BadgeDollarSign, Ban, CheckCircle2, Clapperboard, Coins, ExternalLink, Film, ImageIcon, KeyRound, Loader2, PenSquare, RefreshCw, ShieldAlert, Sparkles, Wand2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError, errMsg } from "@/lib/client/api";
import type { Asset } from "@/lib/client/types";
import { HF_MODELS, HF_TERMINAL, type HFModel } from "@/lib/higgsfield/catalog";
import { MEDIA_CATEGORIES } from "@/lib/client/categories";
import { cn, fmtUsd } from "@/lib/client/cn";
import { fmtMY, relativeTime } from "@/lib/time";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Callout, EmptyState, Progress, SegTabs, Switch } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { MediaPicker } from "@/components/media/media-picker";

type Budget = { spentUsd: number; reservedUsd: number; limitUsd: number; remainingUsd: number };
type Generation = { id: string; kind: "IMAGE" | "VIDEO"; modelId: string; prompt: string; params: Record<string, unknown>; status: string; estimatedCostUsd: number | null; chargedUsd: number | null; error: string | null; createdAt: string; completedAt: string | null; assets: Asset[] };
type Quote = { usd: number; budget: Budget; withinBudget: boolean };

const PRESETS: { id: string; label: string; kind: "IMAGE" | "VIDEO"; prompt: string; aspect?: string; category: string }[] = [
  { id: "broll", label: "Cinematic B-roll", kind: "VIDEO", aspect: "16:9", category: "VIDEOS", prompt: "Cinematic slow dolly shot through a sunlit Kuala Lumpur café in the morning, soft volumetric light, shallow depth of field, warm tones, people quietly journaling, 35mm film look" },
  { id: "reel", label: "Reel / TikTok clip", kind: "VIDEO", aspect: "9:16", category: "REELS", prompt: "Vertical cinematic shot of a young Malaysian professional taking a calm deep breath by a window at golden hour, gentle camera push-in, soft bokeh, hopeful mood" },
  { id: "bg", label: "Animated background", kind: "VIDEO", aspect: "9:16", category: "VIDEOS", prompt: "Seamless abstract background of slowly flowing violet and cyan light ribbons on deep navy, subtle particles, calm, loopable, no text" },
  { id: "poster", label: "Social poster", kind: "IMAGE", aspect: "3:4", category: "POSTERS", prompt: "Editorial poster background for a mental health awareness campaign: soft gradient sky in lavender and teal, a single paper boat on calm water, generous negative space at the top for a headline, minimal, premium" },
  { id: "campaign", label: "Campaign visual", kind: "IMAGE", aspect: "1:1", category: "PERSONAL_BRANDING", prompt: "Premium personal-brand campaign visual: confident Malaysian speaker on a minimal stage with violet rim light and cyan accents, studio photography, crisp detail" },
  { id: "thumbnail", label: "Thumbnail background", kind: "IMAGE", aspect: "16:9", category: "THUMBNAILS", prompt: "High-contrast YouTube thumbnail background: expressive close-up of a tired person at a laptop at night, dramatic side lighting, purple and cyan color grade, empty space on the left for bold text" },
];

export function CreativeStudio() {
  const params = useSearchParams();
  const qc = useQueryClient();
  const [kind, setKind] = React.useState<"IMAGE" | "VIDEO">(params.get("mode") === "video" ? "VIDEO" : "IMAGE");
  const models = HF_MODELS.filter((m) => m.kind === kind);
  const [modelId, setModelId] = React.useState(models[0].id);
  const model = HF_MODELS.find((m) => m.id === modelId) ?? models[0];
  const [prompt, setPrompt] = React.useState("");
  const [values, setValues] = React.useState<Record<string, unknown>>({});
  const [category, setCategory] = React.useState("IMAGES");
  const [source, setSource] = React.useState<Asset | null>(null);
  const [picker, setPicker] = React.useState(false);
  const [quote, setQuote] = React.useState<Quote | null>(null);
  const [confirm, setConfirm] = React.useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["hf-generations"],
    queryFn: () => api<{ configured: boolean; budget: Budget; items: Generation[] }>("/api/higgsfield/generations"),
    refetchInterval: (q) => (q.state.data?.items.some((i) => !HF_TERMINAL.has(i.status)) ? 5000 : false),
  });

  // defaults when model changes
  React.useEffect(() => {
    const v: Record<string, unknown> = {};
    for (const p of model.params) if ("default" in p && p.default !== undefined) v[p.key] = p.default;
    const aspect = params.get("aspect");
    if (aspect && model.params.some((p) => p.key === "aspect_ratio" && p.type === "select" && p.options.includes(aspect))) v.aspect_ratio = aspect;
    setValues(v);
    setQuote(null);
  }, [model.id]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { if (!models.some((m) => m.id === modelId)) setModelId(models[0].id); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (params.get("purpose") === "thumbnail") applyPreset(PRESETS.find((p) => p.id === "thumbnail")!);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => setQuote(null), [prompt, values, source]);

  function applyPreset(p: (typeof PRESETS)[number]) {
    setKind(p.kind);
    setPrompt(p.prompt);
    setCategory(p.category);
    const m = HF_MODELS.find((x) => x.kind === p.kind && !x.needsImage)!;
    setModelId(m.id);
    if (p.aspect) setTimeout(() => setValues((v) => ({ ...v, aspect_ratio: m.params.some((x) => x.key === "aspect_ratio" && x.type === "select" && x.options.includes(p.aspect!)) ? p.aspect : v.aspect_ratio })), 0);
  }

  const estimate = useMutation({
    mutationFn: () => api<Quote>("/api/higgsfield/estimate", { body: { modelId: model.id, prompt, params: values, sourceAssetId: source?.id } }),
    onSuccess: (q) => setQuote(q),
    onError: (e) => toast.error(errMsg(e)),
  });
  const generate = useMutation({
    mutationFn: () => api<Generation>("/api/higgsfield/generate", { body: { modelId: model.id, prompt, params: values, sourceAssetId: source?.id, confirmedUsd: quote!.usd, category } }),
    onSuccess: () => { toast.success("Generation started", { description: "It will appear in your history and Media Library when ready." }); setConfirm(false); setQuote(null); qc.invalidateQueries({ queryKey: ["hf-generations"] }); },
    onError: (e) => { toast.error(errMsg(e)); if (e instanceof ApiError && e.status === 409) { setConfirm(false); setQuote(null); } },
  });

  const configured = data?.configured;
  const budget = data?.budget;

  return (
    <div className="space-y-6">
      {data && !configured && <SetupPanel />}
      <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
        <Card className={cn("relative overflow-hidden", !configured && "opacity-90")}>
          <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-fuchsia-500/10 blur-3xl" />
          <CardHeader icon={<Wand2 />} title="Create" description="Describe your visual. You'll see the exact Higgsfield price before anything is generated."
            action={<SegTabs layoutId="hf-kind" value={kind} onChange={setKind} items={[{ value: "IMAGE", label: <><ImageIcon className="size-3.5" />Image</> }, { value: "VIDEO", label: <><Film className="size-3.5" />Video</> }]} />} />
          <CardBody className="relative space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => <button key={p.id} onClick={() => applyPreset(p)} className="rounded-full border border-border px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-fuchsia-400/40 hover:text-fuchsia-100">{p.kind === "VIDEO" ? <Clapperboard className="mr-1 inline size-3" /> : <ImageIcon className="mr-1 inline size-3" />}{p.label}</button>)}
            </div>
            <Field label="Prompt" hint={`${prompt.length}/5000`}>
              <Textarea value={prompt} onChange={(e) => setPrompt(e.target.value.slice(0, 5000))} rows={5} placeholder="A cinematic, softly lit scene of…" />
            </Field>
            <div className="grid gap-2 sm:grid-cols-2">
              {models.map((m) => (
                <button key={m.id} onClick={() => setModelId(m.id)} className={cn("rounded-xl border p-3 text-left transition-all ring-focus", modelId === m.id ? "border-fuchsia-400/50 bg-fuchsia-500/10" : "border-border hover:border-border-strong")}>
                  <div className="flex items-center justify-between gap-2 text-sm font-medium">{m.name}<Badge>{m.provider}</Badge></div>
                  <div className="mt-1 text-[11px] leading-relaxed text-muted">{m.description}</div>
                </button>
              ))}
            </div>
            {model.note && <div className="text-[11px] text-subtle">{model.note}</div>}
            {model.needsImage && (
              <Field label="Source image">
                <div className="flex items-center gap-3">
                  {source ? <img src={source.url} alt="" className="size-14 rounded-lg object-cover ring-1 ring-border" /> : <div className="grid size-14 place-items-center rounded-lg border border-dashed border-border-strong text-subtle"><ImageIcon className="size-4" /></div>} {/* eslint-disable-line @next/next/no-img-element */}
                  <Button variant="secondary" size="sm" onClick={() => setPicker(true)}>{source ? "Change" : "Choose image"}</Button>
                  <span className="text-[11px] text-subtle">Sent to Higgsfield via a short-lived signed URL.</span>
                </div>
              </Field>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              {model.params.map((p) => (
                <Field key={p.key} label={p.label}>
                  {p.type === "select" ? (
                    <Select value={String(values[p.key] ?? p.default)} onChange={(e) => setValues((v) => ({ ...v, [p.key]: typeof p.options[0] === "number" ? Number(e.target.value) : e.target.value }))}>
                      {p.options.map((o) => <option key={String(o)} value={String(o)}>{String(o)}</option>)}
                    </Select>
                  ) : p.type === "boolean" ? (
                    <div className="flex h-10 items-center"><Switch checked={Boolean(values[p.key])} onCheckedChange={(c) => setValues((v) => ({ ...v, [p.key]: c }))} /></div>
                  ) : (
                    <Input type="number" min={p.min} max={p.max} step={p.step} value={String(values[p.key] ?? p.default ?? "")} onChange={(e) => setValues((v) => ({ ...v, [p.key]: Number(e.target.value) }))} />
                  )}
                </Field>
              ))}
              <Field label="Save to category">
                <Select value={category} onChange={(e) => setCategory(e.target.value)}>{MEDIA_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</Select>
              </Field>
            </div>

            <div className="rounded-xl border border-border bg-bg-elev/60 p-4">
              <AnimatePresence mode="wait">
                {quote ? (
                  <motion.div key="q" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-sm"><Coins className="size-4 text-amber-300" /> Higgsfield price: <b className="font-mono text-lg">{fmtUsd(quote.usd, 3)}</b></div>
                      <div className="mt-0.5 text-xs text-muted">Remaining this month after this: {fmtUsd(Math.max(0, quote.budget.remainingUsd - quote.usd))} of {fmtUsd(quote.budget.limitUsd)}</div>
                      {!quote.withinBudget && <div className="mt-1 text-xs text-rose-300">Over your monthly Higgsfield budget. Raise it in Settings.</div>}
                    </div>
                    <Button variant="primary" disabled={!quote.withinBudget || !configured} onClick={() => setConfirm(true)}><Sparkles /> Generate for {fmtUsd(quote.usd, 3)}</Button>
                  </motion.div>
                ) : (
                  <motion.div key="n" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-muted">Step 1: get a free price quote from Higgsfield (no credits are used).</div>
                    <Button variant="secondary" loading={estimate.isPending} disabled={!configured || !prompt.trim() || (model.needsImage && !source)} onClick={() => estimate.mutate()}><BadgeDollarSign /> Get price</Button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </CardBody>
        </Card>

        <div className="space-y-6">
          {budget && (
            <Card>
              <CardHeader icon={<Coins />} title="Monthly Higgsfield budget" description="Completed generations are charged at the quoted price. Failed or NSFW-blocked generations are not charged." action={<Button asChild size="sm" variant="ghost"><Link href="/settings#budgets">Edit</Link></Button>} />
              <CardBody className="space-y-2">
                <Progress value={budget.limitUsd ? Math.min(1, (budget.spentUsd + budget.reservedUsd) / budget.limitUsd) : 0} />
                <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
                  <span>Spent <b className="text-fg">{fmtUsd(budget.spentUsd)}</b></span>
                  <span>In progress <b className="text-fg">{fmtUsd(budget.reservedUsd)}</b></span>
                  <span>Remaining <b className="text-fg">{fmtUsd(budget.remainingUsd)}</b> of {fmtUsd(budget.limitUsd)}</span>
                </div>
              </CardBody>
            </Card>
          )}
          <History items={data?.items} loading={isLoading} />
        </div>
      </div>

      <MediaPicker open={picker} onOpenChange={setPicker} multiple={false} type="IMAGE" title="Source image" onPick={(a) => setSource(a[0] ?? null)} />
      <Dialog open={confirm} onOpenChange={setConfirm} size="sm" title="Confirm Higgsfield generation" description="This will spend credits from your Higgsfield API balance."
        footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button><Button variant="primary" loading={generate.isPending} onClick={() => generate.mutate()}><Sparkles /> Confirm & spend {quote ? fmtUsd(quote.usd, 3) : ""}</Button></>}>
        {quote && (
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted">Model</span><span>{model.name}</span></div>
            <div className="flex justify-between"><span className="text-muted">Quoted price</span><span className="font-mono">{fmtUsd(quote.usd, 3)}</span></div>
            <div className="flex justify-between"><span className="text-muted">Budget left after</span><span className="font-mono">{fmtUsd(Math.max(0, quote.budget.remainingUsd - quote.usd))}</span></div>
            <Callout tone="warn" icon={<AlertTriangle />}>The server re-checks the price before submitting and refuses to charge more than {fmtUsd(quote.usd, 3)}.</Callout>
          </div>
        )}
      </Dialog>
    </div>
  );
}

function SetupPanel() {
  return (
    <Callout tone="demo" icon={<KeyRound />} title="Higgsfield API is not connected – setup required">
      <ol className="mt-1 list-decimal space-y-0.5 pl-4">
        <li>Create an API key in the Higgsfield developer console. API usage is billed from your Higgsfield <b>API balance</b>, which is separate from a regular Higgsfield app subscription.</li>
        <li>Set <code className="rounded bg-black/30 px-1">HIGGSFIELD_API_KEY_ID</code> and <code className="rounded bg-black/30 px-1">HIGGSFIELD_API_KEY_SECRET</code> in your server environment (never in the browser).</li>
        <li>Optional: set <code className="rounded bg-black/30 px-1">HIGGSFIELD_WEBHOOK_SECRET</code> for instant completion callbacks; otherwise the worker polls status.</li>
      </ol>
      <div className="mt-2">Until then you can explore models and prompts. Price quotes and generation are disabled, and no fake results are shown.</div>
    </Callout>
  );
}

function History({ items, loading }: { items?: Generation[]; loading: boolean }) {
  const qc = useQueryClient();
  const refresh = async (id: string) => { try { await api(`/api/higgsfield/generations/${id}`); qc.invalidateQueries({ queryKey: ["hf-generations"] }); } catch (e) { toast.error(errMsg(e)); } };
  const cancel = async (id: string) => { try { await api(`/api/higgsfield/generations/${id}`, { method: "DELETE" }); toast.success("Cancelled"); qc.invalidateQueries({ queryKey: ["hf-generations"] }); } catch (e) { toast.error(errMsg(e)); } };
  const icon: Record<string, React.ReactNode> = {
    COMPLETED: <CheckCircle2 className="size-4 text-emerald-400" />, FAILED: <XCircle className="size-4 text-rose-400" />, NSFW: <ShieldAlert className="size-4 text-orange-400" />, CANCELED: <Ban className="size-4 text-slate-400" />,
  };
  return (
    <Card>
      <CardHeader icon={<Sparkles />} title="Generation history" description="Outputs are downloaded into your Media Library (Higgsfield deletes them after 7 days)." />
      <CardBody className="space-y-3">
        {loading && <div className="text-sm text-muted">Loading…</div>}
        {items && !items.length && <EmptyState icon={<Sparkles />} title="No generations yet" description="Your AI images and videos will appear here." />}
        {items?.map((g) => (
          <motion.div key={g.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="rounded-xl border border-border bg-surface/50 p-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs">
                  {icon[g.status] ?? <Loader2 className="size-4 animate-spin text-cyan-300" />}
                  <span className="font-medium">{HF_MODELS.find((m) => m.id === g.modelId)?.name ?? g.modelId}</span>
                  <span className="text-subtle">{relativeTime(g.createdAt)}</span>
                </div>
                <div className="mt-1 line-clamp-2 text-xs text-muted">{g.prompt}</div>
              </div>
              <div className="shrink-0 text-right text-[11px]">
                <div className="font-mono">{g.chargedUsd !== null ? `charged ${fmtUsd(g.chargedUsd, 3)}` : g.estimatedCostUsd !== null ? `quote ${fmtUsd(g.estimatedCostUsd, 3)}` : ""}</div>
                <div className="text-subtle">{g.status.toLowerCase().replace("_", " ")}</div>
              </div>
            </div>
            {g.error && <div className="mt-2 text-xs text-rose-200">{g.error}</div>}
            {!HF_TERMINAL.has(g.status) && (
              <div className="mt-2 flex items-center gap-2">
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/5"><motion.div className="h-full w-1/3 rounded-full bg-gradient-to-r from-fuchsia-500 to-cyan-400" animate={{ x: ["-100%", "300%"] }} transition={{ repeat: Infinity, duration: 1.6, ease: "easeInOut" }} /></div>
                <Button size="sm" variant="ghost" onClick={() => refresh(g.id)}><RefreshCw /> Check</Button>
                {g.status === "QUEUED" && <Button size="sm" variant="ghost" onClick={() => cancel(g.id)}><Ban /> Cancel</Button>}
              </div>
            )}
            {g.assets.length > 0 && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {g.assets.map((a) => (
                  <div key={a.id} className="group relative overflow-hidden rounded-lg bg-black ring-1 ring-border">
                    {a.type === "VIDEO" ? <video src={a.url} poster={a.posterUrl ?? undefined} className="aspect-square w-full object-cover" muted loop playsInline onMouseEnter={(e) => e.currentTarget.play()} onMouseLeave={(e) => e.currentTarget.pause()} /> : <img src={a.url} alt="" className="aspect-square w-full object-cover" />} {/* eslint-disable-line @next/next/no-img-element */}
                    <div className="absolute inset-x-0 bottom-0 flex gap-1 bg-gradient-to-t from-black/90 p-1.5 opacity-0 transition-opacity group-hover:opacity-100">
                      <Link href={`/create?media=${a.id}`} className="flex items-center gap-1 rounded bg-violet-500/80 px-1.5 py-0.5 text-[10px]"><PenSquare className="size-3" /> Post</Link>
                      <a href={a.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px]"><ExternalLink className="size-3" /> Open</a>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {g.completedAt && <div className="mt-2 text-[10px] text-subtle">Completed {fmtMY(g.completedAt)}</div>}
          </motion.div>
        ))}
      </CardBody>
    </Card>
  );
}
