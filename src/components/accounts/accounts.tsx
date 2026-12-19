"use client";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Copy, KeyRound, Link2, Link2Off, Plug, Plus, RefreshCw, ShieldCheck, Trash2, UserRound, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNowStrict } from "date-fns";
import { api, errMsg } from "@/lib/client/api";
import { useIntegrations, useMounted } from "@/lib/client/hooks";
import { cn } from "@/lib/client/cn";
import { fmtMY } from "@/lib/time";
import { PLATFORMS, PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { Callout, Skeleton } from "@/components/ui/misc";
import { PlatformIcon } from "@/components/shared/platform-icon";

type Account = {
  id: string; platform: PlatformId; externalId: string; name: string; username: string | null; avatarUrl: string | null; accountType: string | null;
  status: "CONNECTED" | "EXPIRED" | "ERROR" | "DISCONNECTED"; scopes: string[]; metadata: Record<string, unknown> | null; lastTestedAt: string | null; lastError: string | null; connectedAt: string;
  token: { expiresAt: string | null; refreshExpiresAt: string | null; refreshable: boolean; updatedAt: string } | null;
};
type Slug = "facebook" | "instagram" | "threads" | "youtube" | "tiktok";
const ENV: Record<Slug, { vars: string[]; console: string; consoleUrl: string }> = {
  facebook: { vars: ["META_APP_ID", "META_APP_SECRET"], console: "Meta for Developers", consoleUrl: "https://developers.facebook.com/apps" },
  instagram: { vars: ["INSTAGRAM_APP_ID", "INSTAGRAM_APP_SECRET"], console: "Meta for Developers → Instagram API with Instagram Login", consoleUrl: "https://developers.facebook.com/apps" },
  threads: { vars: ["THREADS_APP_ID", "THREADS_APP_SECRET"], console: "Meta for Developers → Threads API", consoleUrl: "https://developers.facebook.com/apps" },
  youtube: { vars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"], console: "Google Cloud Console (YouTube Data API v3)", consoleUrl: "https://console.cloud.google.com/apis/credentials" },
  tiktok: { vars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"], console: "TikTok for Developers (Login Kit + Content Posting API)", consoleUrl: "https://developers.tiktok.com/apps" },
};
const STATUS: Record<Account["status"], { label: string; cls: string; icon: React.ReactNode }> = {
  CONNECTED: { label: "Connected", cls: "text-emerald-300 bg-emerald-400/10 border-emerald-400/30", icon: <CheckCircle2 className="size-3.5" /> },
  EXPIRED: { label: "Expired – reconnect", cls: "text-amber-200 bg-amber-400/10 border-amber-400/30", icon: <Clock className="size-3.5" /> },
  ERROR: { label: "Error", cls: "text-rose-300 bg-rose-400/10 border-rose-400/30", icon: <XCircle className="size-3.5" /> },
  DISCONNECTED: { label: "Disconnected", cls: "text-muted bg-surface-2 border-border", icon: <Link2Off className="size-3.5" /> },
};

export function Accounts() {
  const qc = useQueryClient();
  const params = useSearchParams();
  const router = useRouter();
  const mounted = useMounted();
  const { data: integData } = useIntegrations();
  const integ = mounted ? integData : undefined;
  const { data, isLoading } = useQuery({ queryKey: ["accounts"], queryFn: () => api<{ items: Account[] }>("/api/accounts") });
  const [manualOpen, setManualOpen] = React.useState(false);

  React.useEffect(() => {
    const c = params.get("connected"), e = params.get("error");
    if (c) toast.success(`Connected ${params.get("count") ?? ""} ${c} account(s)`.replace("  ", " "));
    if (e) toast.error("Connection failed", { description: e, duration: 12000 });
    if (c || e) { qc.invalidateQueries({ queryKey: ["accounts"] }); router.replace("/accounts"); }
  }, [params, qc, router]);

  const items = data?.items ?? [];
  return (
    <div className="space-y-6">
      {integ && !integ.status.publicUrlReachable && (
        <Callout tone="warn" icon={<AlertTriangle />}>
          APP_URL is <code className="font-mono">{integ.appUrl}</code>. OAuth redirects work on localhost for testing, but Instagram, Threads and TikTok fetch media from a <b>public HTTPS URL</b> when publishing, so deploy (or use a tunnel) before real publishing.
        </Callout>
      )}
      <div className="grid gap-5 lg:grid-cols-2">
        {PLATFORMS.map((p, i) => (
          <motion.div key={p} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <PlatformCard platform={p} accounts={items.filter((a) => a.platform === p)} loading={isLoading} configured={p === "FACEBOOK_PROFILE" ? true : Boolean(integ?.status[PLATFORM_META[p].integration as Slug])} redirectUri={PLATFORM_META[p].integration ? integ?.redirectUris[PLATFORM_META[p].integration!] : undefined} onManual={() => setManualOpen(true)} />
          </motion.div>
        ))}
      </div>
      <ManualDialog open={manualOpen} onOpenChange={setManualOpen} />
    </div>
  );
}

function PlatformCard({ platform, accounts, loading, configured, redirectUri, onManual }: { platform: PlatformId; accounts: Account[]; loading: boolean; configured: boolean; redirectUri?: string; onManual: () => void }) {
  const m = PLATFORM_META[platform];
  const slug = m.integration as Slug | null;
  // Instagram accounts can also come through the Facebook Page login (Instagram API with Facebook Login).
  const [showReq, setShowReq] = React.useState(false);
  return (
    <Card className="h-full overflow-hidden">
      <div className={cn("h-1 bg-gradient-to-r", m.gradient)} />
      <CardBody className="space-y-4">
        <div className="flex items-start gap-3">
          <PlatformIcon platform={platform} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-semibold">{m.name}</h3>
              {m.publishing === "manual" ? <Badge className="border-orange-400/30 bg-orange-400/10 text-orange-200">Manual publishing</Badge> : configured ? <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">API ready</Badge> : <Badge className="border-fuchsia-400/30 bg-fuchsia-400/10 text-fuchsia-200">Setup required</Badge>}
            </div>
            <p className="mt-0.5 text-xs text-muted">{m.requirements[0]}</p>
          </div>
          {m.publishing === "manual" ? (
            <Button size="sm" variant="secondary" onClick={onManual}><Plus /> Add profile</Button>
          ) : configured ? (
            <Button asChild size="sm" variant="primary"><a href={`/api/oauth/${slug}/start`}><Plug /> {accounts.length ? "Add / reconnect" : "Connect"}</a></Button>
          ) : null}
        </div>

        {loading ? <Skeleton className="h-16" /> : accounts.length ? (
          <div className="space-y-2">{accounts.map((a) => <AccountRow key={a.id} a={a} slug={slug} configured={configured} />)}</div>
        ) : (
          <div className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted">No account connected</div>
        )}

        {!configured && slug && (
          <div className="space-y-2 rounded-xl border border-fuchsia-400/20 bg-fuchsia-400/5 p-3 text-xs">
            <div className="flex items-center gap-2 font-medium text-fuchsia-100"><KeyRound className="size-4" /> Integration setup</div>
            <ol className="list-decimal space-y-1 pl-4 text-muted">
              <li>Create an app in <a className="text-accent underline-offset-2 hover:underline" href={ENV[slug].consoleUrl} target="_blank" rel="noreferrer">{ENV[slug].console}</a>.</li>
              <li>Add this OAuth redirect URI: <CopyCode text={redirectUri ?? ""} /></li>
              <li>Set {ENV[slug].vars.map((v, i) => <React.Fragment key={v}>{i ? " and " : ""}<code className="font-mono text-fg">{v}</code></React.Fragment>)} in the server environment and restart.</li>
            </ol>
          </div>
        )}
        {configured && slug && redirectUri && <div className="text-[11px] text-subtle">Redirect URI: <CopyCode text={redirectUri} /></div>}

        <button onClick={() => setShowReq((s) => !s)} className="flex w-full items-center gap-1.5 text-xs text-muted hover:text-fg">
          <ShieldCheck className="size-3.5" /> Requirements, permissions & app review
          <ChevronDown className={cn("ml-auto size-3.5 transition-transform", showReq && "rotate-180")} />
        </button>
        {showReq && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="space-y-2 overflow-hidden text-xs">
            <ul className="list-disc space-y-1 pl-4 text-muted">{m.requirements.map((r) => <li key={r}>{r}</li>)}</ul>
            {m.scopes.length > 0 && <div className="flex flex-wrap gap-1">{m.scopes.map((s) => <code key={s} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-muted">{s}</code>)}</div>}
            <div className="text-subtle">Thumbnail: {m.thumbnail.note}</div>
          </motion.div>
        )}
      </CardBody>
    </Card>
  );
}

function AccountRow({ a, slug, configured }: { a: Account; slug: Slug | null; configured: boolean }) {
  const qc = useQueryClient();
  const [confirm, setConfirm] = React.useState<null | "disconnect" | "remove">(null);
  const test = useMutation({
    mutationFn: () => api<{ ok: boolean; error?: string; details?: Record<string, unknown> }>(`/api/accounts/${a.id}/test`, { method: "POST" }),
    onSuccess: (r) => { if (r.ok) toast.success(`${a.name}: connection OK`); else toast.error(`${a.name}: test failed`, { description: r.error }); qc.invalidateQueries({ queryKey: ["accounts"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const del = useMutation({
    mutationFn: (remove: boolean) => api<{ note: string }>(`/api/accounts/${a.id}${remove ? "?remove=1" : ""}`, { method: "DELETE" }),
    onSuccess: (r) => { toast.success("Done", { description: r.note }); setConfirm(null); qc.invalidateQueries({ queryKey: ["accounts"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  const st = STATUS[a.status];
  const exp = a.token?.expiresAt ? new Date(a.token.expiresAt) : null;
  const expSoon = exp && exp.getTime() - Date.now() < 7 * 86400000;
  const manual = a.accountType === "MANUAL";
  return (
    <div className="rounded-xl border border-border bg-surface/60 p-3">
      <div className="flex items-center gap-3">
        {a.avatarUrl ? <img src={a.avatarUrl} alt="" className="size-10 rounded-full object-cover" /> : <div className="grid size-10 place-items-center rounded-full bg-surface-2"><UserRound className="size-5 text-muted" /></div>}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{a.name}{a.username && <span className="ml-1.5 text-xs text-muted">@{a.username}</span>}</div>
          <div className="flex flex-wrap items-center gap-x-2 text-[11px] text-muted">
            {a.accountType && <span>{a.accountType.replaceAll("_", " ").toLowerCase()}</span>}
            {manual ? <span>no token – manual tasks only</span> : exp ? <span className={cn(expSoon && "text-amber-300")}>token {exp.getTime() < Date.now() ? "expired" : `expires in ${formatDistanceToNowStrict(exp)}`}{a.token?.refreshable ? " · auto-refresh" : ""}</span> : a.token ? <span>token without expiry</span> : <span>no token stored</span>}
            {a.lastTestedAt && <span>tested {fmtMY(a.lastTestedAt, "d MMM HH:mm")}</span>}
          </div>
        </div>
        <span className={cn("inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]", st.cls)}>{st.icon}{st.label}</span>
      </div>
      {a.lastError && a.status !== "CONNECTED" && <div className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">{a.lastError}</div>}
      {a.platform === "INSTAGRAM" && a.accountType && !["BUSINESS", "MEDIA_CREATOR", "CREATOR"].includes(a.accountType.toUpperCase()) && (
        <div className="mt-2 rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">Personal Instagram accounts cannot publish via the API. Switch to a Professional (Creator or Business) account in Instagram settings, then reconnect.</div>
      )}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {!manual && a.status !== "DISCONNECTED" && <Button size="sm" variant="ghost" loading={test.isPending} onClick={() => test.mutate()}><RefreshCw /> Test</Button>}
        {!manual && slug && configured && (a.status !== "CONNECTED" || expSoon) && <Button asChild size="sm" variant="secondary"><a href={`/api/oauth/${slug}/start`}><Link2 /> Reconnect</a></Button>}
        {!manual && a.status !== "DISCONNECTED" && <Button size="sm" variant="ghost" onClick={() => setConfirm("disconnect")}><Link2Off /> Disconnect</Button>}
        <Button size="sm" variant="ghost" className="text-rose-300" onClick={() => setConfirm("remove")}><Trash2 /> Remove</Button>
      </div>
      <Dialog open={Boolean(confirm)} onOpenChange={(o) => !o && setConfirm(null)} size="sm"
        title={confirm === "remove" ? `Remove ${a.name}?` : `Disconnect ${a.name}?`}
        description={confirm === "remove" ? "Deletes the account and its tokens. Posts that targeted it keep their history, but scheduled targets for it will fail until you choose another account." : "Deletes the stored access tokens. Scheduled posts for this account will fail until you reconnect."}
        footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button><Button variant="danger" loading={del.isPending} onClick={() => del.mutate(confirm === "remove")}>{confirm === "remove" ? "Remove" : "Disconnect"}</Button></>}
      >
        <p className="text-xs text-muted">To fully revoke AZREN&apos;s access, also remove the app from the platform&apos;s own security / connected-apps settings.</p>
      </Dialog>
    </div>
  );
}

function CopyCode({ text }: { text: string }) {
  return (
    <button type="button" onClick={() => { navigator.clipboard.writeText(text); toast.success("Copied"); }} className="inline-flex max-w-full items-center gap-1 rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[10px] text-fg hover:bg-surface-3">
      <span className="truncate">{text}</span><Copy className="size-3 shrink-0" />
    </button>
  );
}

function ManualDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [name, setName] = React.useState("");
  const [url, setUrl] = React.useState("");
  const add = useMutation({
    mutationFn: () => api("/api/accounts/manual", { body: { name, profileUrl: url || undefined } }),
    onSuccess: () => { toast.success("Profile added for manual publishing"); onOpenChange(false); setName(""); setUrl(""); qc.invalidateQueries({ queryKey: ["accounts"] }); },
    onError: (e) => toast.error(errMsg(e)),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Add Facebook personal profile" description="Meta does not allow any app to post to personal profiles. AZREN will create a manual publishing task with downloadable media, a copy-ready caption and a reminder at the scheduled time."
      footer={<><Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button><Button variant="primary" disabled={!name.trim()} loading={add.isPending} onClick={() => add.mutate()}>Add profile</Button></>}>
      <div className="space-y-3">
        <Field label="Display name"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Azren (personal)" /></Field>
        <Field label="Profile URL" hint="optional"><Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://facebook.com/your.profile" /></Field>
        <p className="text-xs text-muted">No password or token is stored.</p>
      </div>
    </Dialog>
  );
}
