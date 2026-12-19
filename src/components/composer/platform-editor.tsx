"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, AlertTriangle, Frame, Hand, ImagePlus, Info, Link2, Lock, RefreshCw, Unlink, X } from "lucide-react";
import { api } from "@/lib/client/api";
import { PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import type { Issue } from "@/lib/client/types";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { Switch, Tip } from "@/components/ui/misc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PlatformIcon } from "@/components/shared/platform-icon";
import { cn } from "@/lib/client/cn";
import { HashtagInput, Counter } from "./hashtag-input";
import { counters, effective, type Action, type ComposerState } from "./state";
import { ThumbnailPicker } from "./thumbnail-picker";

export type Account = { id: string; platform: PlatformId; name: string; username: string | null; avatarUrl: string | null; status: string; accountType: string | null };

type CreatorInfo = { creator_avatar_url?: string; creator_username?: string; creator_nickname?: string; privacy_level_options: string[]; comment_disabled: boolean; duet_disabled: boolean; stitch_disabled: boolean; max_video_post_duration_sec: number };

const PRIVACY_LABEL: Record<string, string> = { PUBLIC_TO_EVERYONE: "Everyone", MUTUAL_FOLLOW_FRIENDS: "Friends", FOLLOWER_OF_CREATOR: "Followers", SELF_ONLY: "Only me" };
const YT_CATEGORIES: [string, string][] = [["22", "People & Blogs"], ["27", "Education"], ["26", "Howto & Style"], ["24", "Entertainment"], ["25", "News & Politics"], ["28", "Science & Technology"], ["29", "Nonprofits & Activism"], ["17", "Sports"], ["10", "Music"], ["1", "Film & Animation"], ["19", "Travel & Events"], ["20", "Gaming"]];

export function PlatformEditor({ s, dispatch, platform, accounts, issues }: { s: ComposerState; dispatch: React.Dispatch<Action>; platform: PlatformId; accounts: Account[]; issues: Issue[] }) {
  const meta = PLATFORM_META[platform];
  const o = s.overrides[platform];
  const e = effective(s, platform);
  const c = counters(s, platform);
  const locked = Boolean(s.locked[platform]);
  const mine = accounts.filter((a) => a.platform === platform);
  const set = (patch: Partial<typeof o>) => dispatch({ type: "override", platform, patch });
  const setting = (patch: Record<string, unknown>) => dispatch({ type: "settings", platform, patch });
  const ensureCustom = () => { if (o.synced) dispatch({ type: "customize", platform }); };

  // default account selection
  React.useEffect(() => {
    if (!o.accountId && mine.length === 1 && mine[0].status === "CONNECTED") set({ accountId: mine[0].id });
  }, [mine.length]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <PlatformIcon platform={platform} size="lg" />
          <div>
            <div className="flex items-center gap-2 font-semibold">{meta.name}
              {meta.publishing === "manual" ? <Badge className="bg-orange-500/15 text-orange-200 ring-orange-400/25"><Hand className="size-3" /> Manual publishing</Badge> : <Badge className="bg-emerald-500/10 text-emerald-200 ring-emerald-400/20">Official API</Badge>}
              {locked && <Badge className="bg-slate-500/15 text-slate-200"><Lock className="size-3" /> Live – read only</Badge>}
            </div>
            <div className="mt-0.5 flex items-center gap-3 text-xs text-muted">
              <Counter value={c.chars} max={meta.captionMax} label="chars" />
              <Counter value={c.hashtags} max={meta.hashtagMax ?? meta.hashtagRecommended} label="#" warnAt={1} />
              {platform === "YOUTUBE" && <Counter value={c.titleChars} max={meta.titleMax} label="title" />}
            </div>
          </div>
        </div>
        {!locked && (o.synced ? (
          <Tip content="Edit this platform independently. Changes to the main content will no longer flow here.">
            <Button size="sm" variant="secondary" onClick={() => dispatch({ type: "customize", platform })}><Unlink /> Customize for {meta.short}</Button>
          </Tip>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => dispatch({ type: "resync", platform })}><RefreshCw /> Sync with main</Button>
        ))}
      </div>

      {/* Account */}
      {meta.publishing === "api" && (
        <Field label="Publish as">
          {mine.length === 0 ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong px-3 py-2.5 text-sm text-muted">
              <span>No {meta.name} account connected – this post will become a manual task.</span>
              <Button asChild size="sm" variant="secondary"><Link href="/accounts"><Link2 /> Connect</Link></Button>
            </div>
          ) : (
            <Select value={o.accountId ?? ""} disabled={locked} onChange={(ev) => set({ accountId: ev.target.value || null })}>
              <option value="">Choose an account…</option>
              {mine.map((a) => <option key={a.id} value={a.id} disabled={a.status !== "CONNECTED"}>{a.name}{a.username ? ` (@${a.username})` : ""}{a.accountType ? ` · ${a.accountType}` : ""}{a.status !== "CONNECTED" ? ` – ${a.status.toLowerCase()}` : ""}</option>)}
            </Select>
          )}
        </Field>
      )}

      <fieldset disabled={locked} className="space-y-4">
        {platform === "YOUTUBE" && (
          <Field label="Video title" hint={<Counter value={c.titleChars} max={meta.titleMax} />}>
            <Input value={e.title} onFocus={ensureCustom} onChange={(ev) => { ensureCustom(); set({ title: ev.target.value }); }} placeholder="A clear, searchable title" />
          </Field>
        )}
        <Field label={platform === "YOUTUBE" ? "Description" : platform === "TIKTOK" ? "Caption (title)" : "Caption"} hint={o.synced ? "Synced with main content" : "Customized"}>
          <Textarea
            value={platform === "YOUTUBE" ? (e.description || e.caption) : e.caption}
            onChange={(ev) => { if (o.synced) dispatch({ type: "customize", platform }); set(platform === "YOUTUBE" ? { description: ev.target.value } : { caption: ev.target.value }); }}
            rows={platform === "THREADS" ? 4 : 6}
            className={cn(o.synced && "border-dashed text-fg/80")}
          />
        </Field>
        <Field label="Hashtags" hint={meta.hashtagMax ? `max ${meta.hashtagMax}` : meta.hashtagRecommended ? `${meta.hashtagRecommended} recommended` : undefined}>
          <HashtagInput value={e.hashtags} max={meta.hashtagMax} onChange={(v) => { if (o.synced) dispatch({ type: "customize", platform }); set({ hashtags: v }); }} />
        </Field>
        {meta.firstComment ? (
          <Field label="First comment" hint={meta.firstCommentNote}>
            <Textarea value={e.firstComment} rows={2} onChange={(ev) => { if (o.synced) dispatch({ type: "customize", platform }); set({ firstComment: ev.target.value }); }} placeholder="Posted automatically right after publishing" />
          </Field>
        ) : meta.firstCommentNote ? (
          <div className="flex items-start gap-2 text-xs text-subtle"><Info className="mt-0.5 size-3.5 shrink-0" /> First comment: {meta.firstCommentNote}</div>
        ) : null}

        {platform === "TIKTOK" && <TikTokSettings s={s} accountId={o.accountId} settings={o.settings} setting={setting} />}
        {platform === "YOUTUBE" && <YouTubeSettings settings={o.settings} setting={setting} />}
        {platform === "INSTAGRAM" && s.media[0]?.type === "VIDEO" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <ToggleRow label="Also show Reel in main feed" checked={o.settings.shareToFeed !== false} onChange={(v) => setting({ shareToFeed: v })} />
          </div>
        )}
        {(platform === "INSTAGRAM" || platform === "TIKTOK") && s.media[0]?.type === "VIDEO" && !o.thumbnailId && (
          <Field label="Cover frame (ms from start)" hint={platform === "TIKTOK" ? "TikTok picks the cover from a frame of the video" : "Used when no custom cover image is set"}>
            <Input type="number" min={0} step={100} value={typeof o.settings.coverTimestampMs === "number" ? String(o.settings.coverTimestampMs) : ""} onChange={(ev) => setting({ coverTimestampMs: ev.target.value === "" ? undefined : Number(ev.target.value) })} placeholder="e.g. 1500" />
          </Field>
        )}
      </fieldset>

      {/* Thumbnail */}
      <ThumbnailSection platform={platform} s={s} locked={locked} onChange={(id, url) => set({ thumbnailId: id, thumbnailUrl: url })} />

      <IssueList issues={issues} />

      {meta.publishing === "manual" && (
        <div className="rounded-xl border border-orange-400/20 bg-orange-500/[0.06] p-3 text-xs text-orange-100/90">
          <div className="mb-1 flex items-center gap-1.5 font-medium"><Hand className="size-3.5" /> How this works</div>
          {meta.requirements.map((r) => <div key={r}>• {r}</div>)}
        </div>
      )}
    </div>
  );
}

function ThumbnailSection({ platform, s, locked, onChange }: { platform: PlatformId; s: ComposerState; locked: boolean; onChange: (id: string | null, url: string | null) => void }) {
  const meta = PLATFORM_META[platform];
  const [open, setOpen] = React.useState(false);
  const o = s.overrides[platform];
  const hasVideo = s.media.some((m) => m.type === "VIDEO");
  const canCustom = meta.thumbnail.mode === "custom-upload" || (meta.thumbnail.mode === "cover-image" && hasVideo);
  return (
    <div className="rounded-xl border border-border bg-white/[0.015] p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2 text-xs">
          <Frame className="mt-0.5 size-4 text-cyan-300" />
          <div>
            <div className="font-medium text-fg">Thumbnail / cover</div>
            <div className="mt-0.5 text-muted">{meta.thumbnail.note}</div>
          </div>
        </div>
        {canCustom && !locked && (
          <div className="flex shrink-0 gap-1.5">
            {o.thumbnailId && <Button size="sm" variant="ghost" onClick={() => onChange(null, null)}><X /> Remove</Button>}
            <Button size="sm" variant="secondary" onClick={() => setOpen(true)}><ImagePlus /> {o.thumbnailId ? "Change" : "Choose"}</Button>
          </div>
        )}
      </div>
      {o.thumbnailUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={o.thumbnailUrl} alt="Selected thumbnail" className="mt-3 h-24 rounded-lg object-cover ring-1 ring-border" />
      )}
      {!canCustom && meta.thumbnail.mode === "cover-image" && <div className="mt-2 text-[11px] text-subtle">Add a video to set a custom Reel cover.</div>}
      <ThumbnailPicker open={open} onOpenChange={setOpen} platform={platform} onPick={(t) => onChange(t.id, t.url)} />
    </div>
  );
}

function TikTokSettings({ s, accountId, settings, setting }: { s: ComposerState; accountId: string | null; settings: Record<string, unknown>; setting: (p: Record<string, unknown>) => void }) {
  const mode = (settings.mode as string) ?? "DIRECT";
  const { data: info, error, isFetching, refetch } = useQuery({
    queryKey: ["tiktok-creator", accountId],
    queryFn: () => api<CreatorInfo>(`/api/accounts/tiktok-creator/${accountId}`),
    enabled: Boolean(accountId) && mode === "DIRECT",
    staleTime: 60_000,
  });
  const video = s.media.find((m) => m.type === "VIDEO");
  const tooLong = info && video?.durationSec && video.durationSec > info.max_video_post_duration_sec;
  const brand = Boolean(settings.brandContent);
  const organic = Boolean(settings.brandOrganic);
  return (
    <div className="space-y-3 rounded-xl border border-border bg-white/[0.015] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-medium">TikTok posting mode</div>
        <div className="inline-flex rounded-lg border border-border p-0.5 text-xs">
          {(["DIRECT", "DRAFT"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setting({ mode: m })} className={cn("rounded-md px-2.5 py-1", mode === m ? "bg-surface-3 text-fg" : "text-muted")}>{m === "DIRECT" ? "Direct Post" : "Upload as Draft"}</button>
          ))}
        </div>
      </div>
      {mode === "DRAFT" ? (
        <div className="text-xs text-muted">The video is sent to your TikTok inbox. Open TikTok to finish editing and post it yourself. AZREN will create a reminder task.</div>
      ) : (
        <>
          {!accountId && <div className="text-xs text-amber-200">Connect and select a TikTok account to load your posting options (required by TikTok before posting).</div>}
          {accountId && isFetching && <div className="text-xs text-muted">Loading creator options from TikTok…</div>}
          {error && <div className="flex items-center gap-2 text-xs text-rose-300"><AlertCircle className="size-3.5" /> Could not load TikTok creator info. <button type="button" className="underline" onClick={() => refetch()}>Retry</button></div>}
          {info && (
            <div className="flex items-center gap-2 text-xs text-muted">
              {info.creator_avatar_url && <img src={info.creator_avatar_url} alt="" className="size-6 rounded-full" />} {/* eslint-disable-line @next/next/no-img-element */}
              Posting to <b className="text-fg">{info.creator_nickname ?? info.creator_username}</b> · max {info.max_video_post_duration_sec}s per video
            </div>
          )}
          {tooLong && <div className="text-xs text-rose-300">This video is longer than your TikTok limit ({info?.max_video_post_duration_sec}s).</div>}
          <Field label="Who can view this video" hint="required – no default">
            <Select value={(settings.privacyLevel as string) ?? ""} onChange={(e) => setting({ privacyLevel: e.target.value })}>
              <option value="">Select privacy…</option>
              {(info?.privacy_level_options ?? ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"]).map((p) => (
                <option key={p} value={p} disabled={brand && p === "SELF_ONLY"}>{PRIVACY_LABEL[p] ?? p}{brand && p === "SELF_ONLY" ? " (not allowed for branded content)" : ""}</option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-2 sm:grid-cols-3">
            <ToggleRow label="Allow comments" checked={!settings.disableComment} disabled={info?.comment_disabled} onChange={(v) => setting({ disableComment: !v })} />
            <ToggleRow label="Allow Duet" checked={!settings.disableDuet} disabled={info?.duet_disabled} onChange={(v) => setting({ disableDuet: !v })} />
            <ToggleRow label="Allow Stitch" checked={!settings.disableStitch} disabled={info?.stitch_disabled} onChange={(v) => setting({ disableStitch: !v })} />
          </div>
          <div className="space-y-2 rounded-lg bg-bg-elev/60 p-3">
            <div className="text-xs font-medium">Content disclosure</div>
            <ToggleRow label="Promotional content: Your brand" checked={organic} onChange={(v) => setting({ brandOrganic: v })} />
            <ToggleRow label="Promotional content: Branded content (paid partnership)" checked={brand} onChange={(v) => setting({ brandContent: v, ...(v && settings.privacyLevel === "SELF_ONLY" ? { privacyLevel: "" } : {}) })} />
            {(brand || organic) && <div className="text-[11px] text-muted">Your video will be labelled “{brand ? "Paid partnership" : "Promotional content"}”.</div>}
            <ToggleRow label="AI-generated content label" checked={Boolean(settings.isAigc)} onChange={(v) => setting({ isAigc: v })} />
          </div>
          <label className="flex items-start gap-2 text-xs text-muted">
            <input type="checkbox" className="mt-0.5 accent-violet-500" checked={Boolean(settings.consent)} onChange={(e) => setting({ consent: e.target.checked })} />
            <span>By posting, I agree to TikTok&apos;s {brand ? <>Branded Content Policy and </> : null}Music Usage Confirmation. I understand it may take a few minutes for the post to process and appear.</span>
          </label>
        </>
      )}
    </div>
  );
}

function YouTubeSettings({ settings, setting }: { settings: Record<string, unknown>; setting: (p: Record<string, unknown>) => void }) {
  return (
    <div className="space-y-3 rounded-xl border border-border bg-white/[0.015] p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Visibility">
          <Select value={(settings.privacyStatus as string) ?? "private"} onChange={(e) => setting({ privacyStatus: e.target.value })}>
            <option value="public">Public</option><option value="unlisted">Unlisted</option><option value="private">Private</option>
          </Select>
        </Field>
        <Field label="Category">
          <Select value={(settings.categoryId as string) ?? "22"} onChange={(e) => setting({ categoryId: e.target.value })}>
            {YT_CATEGORIES.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </Select>
        </Field>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <ToggleRow label="Made for kids (COPPA)" checked={Boolean(settings.madeForKids)} onChange={(v) => setting({ madeForKids: v })} />
        <ToggleRow label="Notify subscribers" checked={settings.notifySubscribers !== false} onChange={(v) => setting({ notifySubscribers: v })} />
        <ToggleRow label="Contains altered or synthetic media" checked={Boolean(settings.containsSyntheticMedia)} onChange={(v) => setting({ containsSyntheticMedia: v })} />
      </div>
      <div className="text-[11px] text-subtle">Unverified Google API projects upload as private regardless of this setting. AZREN reports the real visibility after upload.</div>
    </div>
  );
}

function ToggleRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn("flex items-center justify-between gap-3 rounded-lg px-1 py-1 text-xs", disabled && "opacity-50")}>
      <span className="text-muted">{label}{disabled ? " (disabled by creator)" : ""}</span>
      <Switch checked={disabled ? false : checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

export function IssueList({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null;
  const icon = { error: <AlertCircle className="size-3.5 text-rose-300" />, warning: <AlertTriangle className="size-3.5 text-amber-300" />, info: <Info className="size-3.5 text-cyan-300" /> };
  return (
    <ul className="space-y-1.5">
      {issues.map((i, k) => (
        <li key={k} className={cn("flex items-start gap-2 rounded-lg px-2.5 py-1.5 text-xs", i.level === "error" ? "bg-rose-500/[0.08] text-rose-100" : i.level === "warning" ? "bg-amber-500/[0.07] text-amber-100" : "bg-cyan-500/[0.05] text-cyan-100/90")}>
          <span className="mt-0.5 shrink-0">{icon[i.level]}</span>{i.message}
        </li>
      ))}
    </ul>
  );
}
