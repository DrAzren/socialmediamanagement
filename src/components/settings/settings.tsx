"use client";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Brush, CheckCircle2, CircleDashed, Coins, KeyRound, Lock, Palette, PenLine, Plus, ScrollText, Server, Star, Trash2, UserRound, Zap } from "lucide-react";
import { toast } from "sonner";
import { api, errMsg } from "@/lib/client/api";
import { useIntegrations } from "@/lib/client/hooks";
import { cn, fmtUsd } from "@/lib/client/cn";
import { fmtMY } from "@/lib/time";
import { TONES, TONE_LABEL } from "@/lib/ai/shared";
import { PLATFORMS, PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Callout, Progress, Skeleton, Switch } from "@/components/ui/misc";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { useMotionPref } from "@/components/shell/providers";
import { MediaPicker } from "@/components/media/media-picker";

type Settings = {
  brandName: string | null; brandHandle: string | null; brandLogoAssetId: string | null; defaultPlatforms: PlatformId[]; defaultTone: string; defaultLanguage: "en" | "ms" | "mixed";
  reducedMotion: boolean; aiMonthlyLimitUsd: number; higgsfieldMonthlyLimitUsd: number; notifyOnFailure: boolean; profile: { name: string | null; email: string };
};
type Style = { id: string; name: string; tone: string; instructions: string; sample: string | null; isDefault: boolean };
type Log = { id: string; level: "INFO" | "WARN" | "ERROR"; event: string; message: string; platform: PlatformId | null; createdAt: string; post: { id: string; title: string | null; caption: string } | null };

const SECTIONS = [
  { id: "profile", label: "Profile & brand", icon: <UserRound /> },
  { id: "defaults", label: "Defaults", icon: <PenLine /> },
  { id: "budgets", label: "Budgets", icon: <Coins /> },
  { id: "appearance", label: "Appearance", icon: <Palette /> },
  { id: "styles", label: "Writing styles", icon: <Brush /> },
  { id: "integrations", label: "Integrations", icon: <Server /> },
  { id: "security", label: "Security", icon: <Lock /> },
  { id: "logs", label: "Publishing log", icon: <ScrollText /> },
];

export function SettingsPage() {
  const qc = useQueryClient();
  const { data: s, isLoading } = useQuery({ queryKey: ["settings"], queryFn: () => api<Settings>("/api/settings") });
  const [form, setForm] = React.useState<Settings | null>(null);
  React.useEffect(() => { if (s && !form) setForm(s); }, [s, form]);
  const { setReduced } = useMotionPref();
  const save = useMutation({
    mutationFn: (patch: Partial<Settings> & { name?: string; currentPassword?: string; newPassword?: string }) => api<Settings>("/api/settings", { method: "PATCH", body: patch }),
    onSuccess: () => { toast.success("Settings saved"); qc.invalidateQueries({ queryKey: ["settings"] }); qc.invalidateQueries({ queryKey: ["me"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  if (isLoading || !form) return <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>;
  return (
    <div className="grid gap-6 lg:grid-cols-[200px_1fr]">
      <nav className="hidden lg:block">
        <div className="sticky top-24 space-y-0.5">
          {SECTIONS.map((x) => <a key={x.id} href={`#${x.id}`} className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-fg [&_svg]:size-4">{x.icon}{x.label}</a>)}
        </div>
      </nav>
      <div className="min-w-0 space-y-6">
        <Section id="profile" icon={<UserRound />} title="Profile & brand" description="Used for previews, the thumbnail handle layer and AI captions.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Your name"><Input value={form.profile.name ?? ""} onChange={(e) => set("profile", { ...form.profile, name: e.target.value })} /></Field>
            <Field label="Email" hint="login"><Input value={form.profile.email} disabled /></Field>
            <Field label="Brand name"><Input value={form.brandName ?? ""} onChange={(e) => set("brandName", e.target.value)} placeholder="AZREN" /></Field>
            <Field label="Handle" hint="shown on thumbnails"><Input value={form.brandHandle ?? ""} onChange={(e) => set("brandHandle", e.target.value)} placeholder="@azren" /></Field>
          </div>
          <BrandLogo id={form.brandLogoAssetId} onChange={(id) => set("brandLogoAssetId", id)} />
          <SaveRow loading={save.isPending} onSave={() => save.mutate({ name: form.profile.name ?? "", brandName: form.brandName, brandHandle: form.brandHandle, brandLogoAssetId: form.brandLogoAssetId })} />
        </Section>

        <Section id="defaults" icon={<PenLine />} title="Composer defaults">
          <Label2>Default platforms for new posts</Label2>
          <div className="flex flex-wrap gap-2">
            {PLATFORMS.map((p) => {
              const on = form.defaultPlatforms.includes(p);
              return (
                <button key={p} type="button" onClick={() => set("defaultPlatforms", on ? form.defaultPlatforms.filter((x) => x !== p) : [...form.defaultPlatforms, p])}
                  className={cn("flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors", on ? "border-accent/60 bg-accent/10" : "border-border hover:border-border-strong")}>
                  <PlatformIcon platform={p} size="xs" />{PLATFORM_META[p].short}
                </button>
              );
            })}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Default AI tone"><Select value={form.defaultTone} onChange={(e) => set("defaultTone", e.target.value)}>{TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}</Select></Field>
            <Field label="Default language"><Select value={form.defaultLanguage} onChange={(e) => set("defaultLanguage", e.target.value as Settings["defaultLanguage"])}><option value="en">English</option><option value="ms">Bahasa Melayu</option><option value="mixed">Mixed (Manglish)</option></Select></Field>
          </div>
          <label className="flex items-center justify-between gap-3 text-sm"><span>Notify me when publishing fails<span className="block text-xs text-muted">In-app notification with a retry button</span></span><Switch checked={form.notifyOnFailure} onCheckedChange={(v) => set("notifyOnFailure", v)} /></label>
          <SaveRow loading={save.isPending} onSave={() => save.mutate({ defaultPlatforms: form.defaultPlatforms, defaultTone: form.defaultTone, defaultLanguage: form.defaultLanguage, notifyOnFailure: form.notifyOnFailure })} />
        </Section>

        <Section id="budgets" icon={<Coins />} title="Monthly spending limits" description="Hard caps checked on the server before every paid AI call. Every paid action shows its estimated cost first and needs your confirmation.">
          <Budgets aiLimit={form.aiMonthlyLimitUsd} hfLimit={form.higgsfieldMonthlyLimitUsd} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Claude AI captions (USD / month)"><Input type="number" min={0} step={1} value={form.aiMonthlyLimitUsd} onChange={(e) => set("aiMonthlyLimitUsd", Number(e.target.value))} /></Field>
            <Field label="Higgsfield generations (USD / month)"><Input type="number" min={0} step={1} value={form.higgsfieldMonthlyLimitUsd} onChange={(e) => set("higgsfieldMonthlyLimitUsd", Number(e.target.value))} /></Field>
          </div>
          <SaveRow loading={save.isPending} onSave={() => save.mutate({ aiMonthlyLimitUsd: form.aiMonthlyLimitUsd, higgsfieldMonthlyLimitUsd: form.higgsfieldMonthlyLimitUsd })} />
        </Section>

        <Section id="appearance" icon={<Palette />} title="Appearance & motion">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Reduce motion<span className="block text-xs text-muted">Turns off page transitions, intro and decorative animation. Your OS “reduce motion” setting is always respected.</span></span>
            <Switch checked={form.reducedMotion} onCheckedChange={(v) => { set("reducedMotion", v); setReduced(v); save.mutate({ reducedMotion: v }); }} />
          </label>
        </Section>

        <Section id="styles" icon={<Brush />} title="Saved writing styles" description="The AI assistant follows the selected style's instructions and sample.">
          <Styles />
        </Section>

        <Section id="integrations" icon={<Server />} title="Integrations" description="Credentials live only in server environment variables and are never sent to the browser.">
          <IntegrationsList />
        </Section>

        <Section id="security" icon={<Lock />} title="Security">
          <PasswordForm onSave={(currentPassword, newPassword) => save.mutateAsync({ currentPassword, newPassword })} />
        </Section>

        <Section id="logs" icon={<ScrollText />} title="Publishing log" description="Latest engine events across all posts">
          <Logs />
        </Section>
      </div>
    </div>
  );
}

function Section({ id, icon, title, description, children }: { id: string; icon: React.ReactNode; title: string; description?: string; children: React.ReactNode }) {
  return (
    <motion.section id={id} initial={{ opacity: 0, y: 8 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} className="scroll-mt-24">
      <Card><CardHeader icon={icon} title={title} description={description} /><CardBody className="space-y-4">{children}</CardBody></Card>
    </motion.section>
  );
}
const Label2 = ({ children }: { children: React.ReactNode }) => <div className="text-xs font-medium text-muted">{children}</div>;
const SaveRow = ({ onSave, loading }: { onSave: () => void; loading: boolean }) => <div className="flex justify-end"><Button variant="primary" size="sm" loading={loading} onClick={onSave}>Save</Button></div>;

function BrandLogo({ id, onChange }: { id: string | null; onChange: (id: string | null) => void }) {
  const [open, setOpen] = React.useState(false);
  const { data } = useQuery({ queryKey: ["media", "logo", id], queryFn: () => api<{ items: { id: string; url: string; name: string }[] }>(`/api/media?type=IMAGE&take=200`), enabled: Boolean(id) });
  const logo = data?.items.find((a) => a.id === id);
  return (
    <div className="flex items-center gap-3">
      <div className="grid size-14 place-items-center overflow-hidden rounded-xl border border-border bg-surface-2">{logo ? <img src={logo.url} alt="" className="size-full object-contain" /> : <span className="text-[10px] text-subtle">No logo</span>}</div>
      <div className="flex gap-2">
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>{id ? "Change logo" : "Choose logo"}</Button>
        {id && <Button size="sm" variant="ghost" onClick={() => onChange(null)}>Remove</Button>}
      </div>
      <span className="text-xs text-muted">Used by the Thumbnail Studio logo layer.</span>
      <MediaPicker open={open} onOpenChange={setOpen} multiple={false} type="IMAGE" title="Choose brand logo" onPick={(a) => a[0] && onChange(a[0].id)} />
    </div>
  );
}

function Budgets({ aiLimit, hfLimit }: { aiLimit: number; hfLimit: number }) {
  const { data: ai } = useQuery({ queryKey: ["ai-history"], queryFn: () => api<{ month: { costUsd: number; count: number } }>("/api/ai/history") });
  const { data: hf } = useQuery({ queryKey: ["hf-generations"], queryFn: () => api<{ configured: boolean; budget: { spentUsd: number; reservedUsd: number; limitUsd: number } }>("/api/higgsfield/generations") });
  const rows = [
    { label: "Claude AI", spent: ai?.month.costUsd ?? 0, limit: aiLimit, note: ai ? `${ai.month.count} generations this month` : "" },
    { label: "Higgsfield", spent: (hf?.budget.spentUsd ?? 0) + (hf?.budget.reservedUsd ?? 0), limit: hfLimit, note: hf?.budget.reservedUsd ? `incl. ${fmtUsd(hf.budget.reservedUsd)} reserved for running jobs` : hf && !hf.configured ? "API not configured" : "" },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {rows.map((r) => (
        <div key={r.label} className="rounded-xl border border-border bg-bg-elev/60 p-3">
          <div className="flex items-baseline justify-between text-sm"><span>{r.label}</span><span className="font-mono text-xs">{fmtUsd(r.spent)} / {fmtUsd(r.limit, 2)}</span></div>
          <Progress value={r.limit ? Math.min(1, r.spent / r.limit) : 0} className="mt-2" />
          {r.note && <div className="mt-1.5 text-[11px] text-subtle">{r.note}</div>}
        </div>
      ))}
    </div>
  );
}

function Styles() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["ai-styles"], queryFn: () => api<{ items: Style[] }>("/api/ai/styles") });
  const [draft, setDraft] = React.useState({ name: "", tone: "EDUCATIONAL", instructions: "", sample: "", isDefault: false });
  const create = useMutation({
    mutationFn: () => api("/api/ai/styles", { body: { ...draft, sample: draft.sample || null } }),
    onSuccess: () => { toast.success("Style saved"); setDraft({ name: "", tone: "EDUCATIONAL", instructions: "", sample: "", isDefault: false }); qc.invalidateQueries({ queryKey: ["ai-styles"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const del = useMutation({ mutationFn: (id: string) => api(`/api/ai/styles/${id}`, { method: "DELETE" }), onSuccess: () => qc.invalidateQueries({ queryKey: ["ai-styles"] }), onError: (e) => toast.error(errMsg(e)) });
  return (
    <div className="space-y-4">
      {data?.items.length ? (
        <div className="space-y-2">
          {data.items.map((s) => (
            <div key={s.id} className="flex items-start gap-3 rounded-xl border border-border bg-surface/50 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm font-medium">{s.name}{s.isDefault && <Star className="size-3.5 fill-amber-300 text-amber-300" />}<span className="text-xs font-normal text-muted">{TONE_LABEL[s.tone as keyof typeof TONE_LABEL] ?? s.tone}</span></div>
                <p className="mt-0.5 line-clamp-2 text-xs text-muted">{s.instructions}</p>
              </div>
              <Button size="icon-sm" variant="ghost" aria-label="Delete style" onClick={() => del.mutate(s.id)}><Trash2 /></Button>
            </div>
          ))}
        </div>
      ) : <div className="text-sm text-muted">No saved styles yet.</div>}
      <div className="space-y-3 rounded-xl border border-dashed border-border p-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Style name"><Input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="e.g. Warm psychoeducation" /></Field>
          <Field label="Tone"><Select value={draft.tone} onChange={(e) => setDraft({ ...draft, tone: e.target.value })}>{TONES.map((t) => <option key={t} value={t}>{TONE_LABEL[t]}</option>)}</Select></Field>
        </div>
        <Field label="Instructions"><Textarea rows={3} value={draft.instructions} onChange={(e) => setDraft({ ...draft, instructions: e.target.value })} placeholder="Short sentences, empathetic, no medical claims, end with a gentle question, mix in some Malay phrases…" /></Field>
        <Field label="Sample caption" hint="optional"><Textarea rows={2} value={draft.sample} onChange={(e) => setDraft({ ...draft, sample: e.target.value })} /></Field>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm"><Switch checked={draft.isDefault} onCheckedChange={(v) => setDraft({ ...draft, isDefault: v })} /> Use as default</label>
          <Button size="sm" variant="primary" disabled={!draft.name || !draft.instructions} loading={create.isPending} onClick={() => create.mutate()}><Plus /> Save style</Button>
        </div>
      </div>
    </div>
  );
}

function IntegrationsList() {
  const { data: i } = useIntegrations();
  if (!i) return <Skeleton className="h-40" />;
  const rows: { ok: boolean; label: string; detail: string; env: string }[] = [
    { ok: true, label: "Database", detail: "PostgreSQL via Prisma", env: "DATABASE_URL" },
    { ok: i.status.storage, label: `Media storage (${i.status.storageDriver})`, detail: i.status.storageDriver === "local" ? "Local disk – fine for a single server; use Supabase Storage on Vercel" : "Supabase Storage", env: "STORAGE_DRIVER, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY" },
    { ok: i.status.cron, label: "Scheduled publishing", detail: `Cron endpoint ${i.cronUrl} (or run the worker: npm run worker)`, env: "CRON_SECRET" },
    { ok: i.status.publicUrlReachable, label: "Public app URL", detail: i.appUrl, env: "APP_URL" },
    { ok: i.ffmpeg, label: "ffmpeg", detail: i.ffmpeg ? "Video probing, frame extraction and repurposing clips" : "Not found – video duration checks and clip cutting are limited", env: "system package" },
    { ok: i.status.anthropic, label: "Claude AI captions", detail: i.status.anthropic ? `Model ${i.aiModel}` : "Demo mode: offline templates, $0", env: "ANTHROPIC_API_KEY, AI_MODEL" },
    { ok: i.status.higgsfield, label: "Higgsfield API", detail: i.status.higgsfield ? "Configured (API billing is separate from a Higgsfield app subscription)" : "Not configured – AI Creative Studio shows setup", env: "HIGGSFIELD_API_KEY_ID, HIGGSFIELD_API_KEY_SECRET" },
    { ok: i.status.higgsfieldWebhook, label: "Higgsfield webhook", detail: i.webhookUrl, env: "HIGGSFIELD_WEBHOOK_SECRET" },
    { ok: i.status.facebook, label: "Meta (Facebook Pages)", detail: i.redirectUris.facebook, env: "META_APP_ID, META_APP_SECRET" },
    { ok: i.status.instagram, label: "Instagram", detail: i.redirectUris.instagram, env: "INSTAGRAM_APP_ID, INSTAGRAM_APP_SECRET" },
    { ok: i.status.threads, label: "Threads", detail: i.redirectUris.threads, env: "THREADS_APP_ID, THREADS_APP_SECRET" },
    { ok: i.status.youtube, label: "YouTube (Google)", detail: i.redirectUris.youtube, env: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET" },
    { ok: i.status.tiktok, label: "TikTok", detail: i.redirectUris.tiktok, env: "TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET" },
  ];
  return (
    <div className="divide-y divide-border">
      {rows.map((r) => (
        <div key={r.label} className="flex items-start gap-3 py-2.5">
          {r.ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-400" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-fuchsia-300" />}
          <div className="min-w-0 flex-1">
            <div className="text-sm">{r.label}</div>
            <div className="truncate text-xs text-muted">{r.detail}</div>
          </div>
          <code className="hidden max-w-[45%] truncate rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-subtle sm:block">{r.env}</code>
        </div>
      ))}
      <div className="pt-3"><Callout tone="info" icon={<KeyRound />}>Edit <code className="font-mono">.env</code> (or your host&apos;s environment settings) and restart the server to change integrations. See README → Integrations.</Callout></div>
    </div>
  );
}

function PasswordForm({ onSave }: { onSave: (cur: string, next: string) => Promise<unknown> }) {
  const [cur, setCur] = React.useState("");
  const [next, setNext] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const mismatch = confirm.length > 0 && next !== confirm;
  return (
    <form className="grid gap-3 sm:grid-cols-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { await onSave(cur, next); setCur(""); setNext(""); setConfirm(""); } catch { /* toast shown */ } finally { setBusy(false); } }}>
      <Field label="Current password"><Input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
      <Field label="New password" hint="min. 10 characters"><Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
      <Field label="Confirm"><Input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
      <div className="flex items-center justify-between sm:col-span-3">
        <span className={cn("text-xs", mismatch ? "text-rose-300" : "text-muted")}>{mismatch ? "Passwords do not match" : "Sessions are HTTP-only, signed cookies. Social media passwords are never stored."}</span>
        <Button type="submit" size="sm" variant="primary" loading={busy} disabled={!cur || next.length < 10 || next !== confirm}><Lock /> Change password</Button>
      </div>
    </form>
  );
}

function Logs() {
  const [level, setLevel] = React.useState("");
  const { data, isLoading } = useQuery({ queryKey: ["logs", level], queryFn: () => api<{ items: Log[]; jobs: { status: string; type: string; _count: number }[] }>(`/api/logs${level ? `?level=${level}` : ""}`) });
  const color = { INFO: "text-cyan-300", WARN: "text-amber-300", ERROR: "text-rose-300" };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={level} onChange={(e) => setLevel(e.target.value)} className="h-8 w-36"><option value="">All levels</option><option value="INFO">Info</option><option value="WARN">Warnings</option><option value="ERROR">Errors</option></Select>
        {data?.jobs.map((j) => <span key={j.status + j.type} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted"><Zap className="mr-1 inline size-3" />{j.type.toLowerCase()} · {j.status.toLowerCase()}: {j._count}</span>)}
      </div>
      {isLoading ? <Skeleton className="h-32" /> : !data?.items.length ? <div className="text-sm text-muted">No log entries yet.</div> : (
        <div className="max-h-96 space-y-1 overflow-auto font-mono text-[11px]">
          {data.items.map((l) => (
            <div key={l.id} className="flex gap-2 rounded px-2 py-1 hover:bg-surface-2">
              <span className="shrink-0 text-subtle">{fmtMY(l.createdAt, "d MMM HH:mm:ss")}</span>
              <span className={cn("w-11 shrink-0", color[l.level])}>{l.level}</span>
              {l.platform ? <PlatformIcon platform={l.platform} size="xs" /> : <span className="w-4" />}
              <span className="min-w-0 flex-1 text-muted"><span className="text-fg">{l.event}</span> {l.message}{l.post && <a href={`/posts/${l.post.id}`} className="ml-1 text-accent hover:underline">→ {l.post.title || l.post.caption.slice(0, 30) || "post"}</a>}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
