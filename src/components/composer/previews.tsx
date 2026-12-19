"use client";
import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, Globe2, Heart, MessageCircle, MoreHorizontal, Music2, Play, Repeat2, Send, Share2, ThumbsDown, ThumbsUp, Plus } from "lucide-react";
import type { Asset } from "@/lib/client/types";
import { PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";
import { PlatformGlyph, PlatformIcon } from "@/components/shared/platform-icon";
import { cn } from "@/lib/client/cn";
import { fmtDur } from "@/lib/platforms/validate";

export type PreviewData = {
  platform: PlatformId;
  text: string;
  title: string;
  media: Asset[];
  thumbnailUrl: string | null;
  firstComment: string;
  location: string;
  name: string;
  handle: string;
  avatarUrl?: string | null;
  contentType: string;
};

/** Renders hashtags and mentions highlighted, line breaks preserved. */
function RichText({ text, className, clamp, linkClass = "text-sky-400" }: { text: string; className?: string; clamp?: number; linkClass?: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const parts = text.split(/(#[\p{L}\p{N}_]+|@[\w.]+|https?:\/\/\S+)/gu);
  const long = clamp !== undefined && text.length > clamp;
  const shown = long && !expanded ? null : parts;
  return (
    <div className={cn("whitespace-pre-wrap break-words", className)}>
      {shown
        ? shown.map((p, i) => (/^[#@]|^https?:/u.test(p) ? <span key={i} className={linkClass}>{p}</span> : <React.Fragment key={i}>{p}</React.Fragment>))
        : <>{text.slice(0, clamp)}… <button className="opacity-60" onClick={() => setExpanded(true)}>more</button></>}
    </div>
  );
}

function MediaView({ media, className, fit = "cover", poster }: { media: Asset[]; className?: string; fit?: "cover" | "contain"; poster?: string | null }) {
  const [idx, setIdx] = React.useState(0);
  const m = media[Math.min(idx, media.length - 1)];
  if (!m) return null;
  return (
    <div className={cn("relative overflow-hidden bg-black", className)}>
      {m.type === "VIDEO" ? (
        <video key={m.id} src={m.url} poster={poster ?? m.posterUrl ?? undefined} className={cn("size-full", fit === "cover" ? "object-cover" : "object-contain")} muted loop playsInline controls preload="metadata" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={m.url} alt="" className={cn("size-full", fit === "cover" ? "object-cover" : "object-contain")} />
      )}
      {media.length > 1 && (
        <>
          <div className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-white">{idx + 1}/{media.length}</div>
          <div className="absolute inset-x-0 bottom-2 flex justify-center gap-1">
            {media.map((x, i) => <button key={x.id} aria-label={`Slide ${i + 1}`} onClick={() => setIdx(i)} className={cn("size-1.5 rounded-full", i === idx ? "bg-sky-400" : "bg-white/50")} />)}
          </div>
        </>
      )}
    </div>
  );
}

function Avatar({ d, size = 36 }: { d: PreviewData; size?: number }) {
  return d.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={d.avatarUrl} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <div className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-cyan-400 text-xs font-semibold text-white" style={{ width: size, height: size }}>{d.name.slice(0, 1).toUpperCase()}</div>
  );
}

function FacebookPreview({ d }: { d: PreviewData }) {
  return (
    <div className="overflow-hidden rounded-xl bg-[#242526] text-[#e4e6eb] shadow-xl">
      <div className="flex items-center gap-2.5 p-3">
        <Avatar d={d} />
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-semibold">{d.name}</div>
          <div className="flex items-center gap-1 text-[12px] text-[#b0b3b8]">Just now · <Globe2 className="size-3" />{d.location ? ` · ${d.location}` : ""}</div>
        </div>
        <MoreHorizontal className="size-5 text-[#b0b3b8]" />
      </div>
      {d.text && <RichText text={d.text} clamp={480} className="px-3 pb-3 text-[14px] leading-snug" linkClass="text-[#4599ff]" />}
      {d.media.length > 0 && <MediaView media={d.media} className="aspect-[4/5] max-h-[480px] w-full" fit="contain" />}
      <div className="flex items-center justify-around border-t border-white/10 px-2 py-1.5 text-[13px] font-semibold text-[#b0b3b8]">
        <span className="flex items-center gap-1.5 py-1"><ThumbsUp className="size-4" /> Like</span>
        <span className="flex items-center gap-1.5 py-1"><MessageCircle className="size-4" /> Comment</span>
        <span className="flex items-center gap-1.5 py-1"><Share2 className="size-4" /> Share</span>
      </div>
      {d.firstComment && <Comment d={d} dark="#3a3b3c" />}
    </div>
  );
}

function Comment({ d, dark }: { d: PreviewData; dark: string }) {
  return (
    <div className="flex gap-2 border-t border-white/10 p-3">
      <Avatar d={d} size={28} />
      <div className="rounded-2xl px-3 py-1.5 text-[13px]" style={{ background: dark }}>
        <div className="text-[12px] font-semibold">{d.name}</div>
        <RichText text={d.firstComment} />
      </div>
    </div>
  );
}

function InstagramPreview({ d }: { d: PreviewData }) {
  const reel = d.media[0]?.type === "VIDEO";
  if (reel) return <VerticalPreview d={d} variant="reels" />;
  return (
    <div className="overflow-hidden rounded-xl bg-black text-white shadow-xl ring-1 ring-white/10">
      <div className="flex items-center gap-2.5 p-3">
        <div className="rounded-full bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] p-[2px]"><div className="rounded-full bg-black p-[2px]"><Avatar d={d} size={30} /></div></div>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[13px] font-semibold">{d.handle}</div>
          {d.location && <div className="text-[11px] text-white/70">{d.location}</div>}
        </div>
        <MoreHorizontal className="size-5" />
      </div>
      {d.media.length > 0 ? <MediaView media={d.media} className="aspect-[4/5] w-full" /> : <div className="grid aspect-[4/5] place-items-center bg-zinc-900 text-xs text-white/50">Instagram requires an image or video</div>}
      <div className="flex items-center gap-4 px-3 pt-3"><Heart className="size-6" /><MessageCircle className="size-6" /><Send className="size-6" /><Bookmark className="ml-auto size-6" /></div>
      <div className="px-3 pb-3 pt-2 text-[13px]">
        <RichText text={`${d.handle} ${d.text}`} clamp={125} linkClass="text-[#e0f1ff]" />
        {d.firstComment && <div className="mt-1.5 text-white/60"><b className="text-white">{d.handle}</b> {d.firstComment}</div>}
      </div>
    </div>
  );
}

function ThreadsPreview({ d }: { d: PreviewData }) {
  return (
    <div className="rounded-xl bg-[#101010] p-4 text-[#f3f5f7] shadow-xl ring-1 ring-white/10">
      <div className="flex gap-3">
        <div className="flex flex-col items-center"><Avatar d={d} />{d.firstComment && <div className="mt-2 w-px flex-1 bg-white/15" />}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-[14px]"><b>{d.handle}</b><span className="text-[#777]">· now</span></div>
          <RichText text={d.text || " "} className="mt-0.5 text-[14px] leading-snug" linkClass="text-[#3c9aff]" />
          {d.media.length > 0 && <MediaView media={d.media} className="mt-2.5 aspect-[4/5] max-h-80 w-full rounded-lg" />}
          <div className="mt-3 flex gap-5 text-[#ccc]"><Heart className="size-[18px]" /><MessageCircle className="size-[18px]" /><Repeat2 className="size-[18px]" /><Send className="size-[18px]" /></div>
        </div>
      </div>
      {d.firstComment && (
        <div className="mt-3 flex gap-3">
          <Avatar d={d} size={36} />
          <div className="min-w-0 flex-1"><div className="text-[14px]"><b>{d.handle}</b> <span className="text-[#777]">· now</span></div><RichText text={d.firstComment} className="text-[14px]" linkClass="text-[#3c9aff]" /></div>
        </div>
      )}
    </div>
  );
}

function YouTubePreview({ d }: { d: PreviewData }) {
  const v = d.media.find((m) => m.type === "VIDEO");
  const vertical = v?.width && v?.height ? v.height > v.width : false;
  if (vertical && (v?.durationSec ?? 0) <= 180) return <VerticalPreview d={d} variant="shorts" />;
  const poster = d.thumbnailUrl ?? v?.posterUrl;
  return (
    <div className="overflow-hidden rounded-xl bg-[#0f0f0f] text-white shadow-xl ring-1 ring-white/10">
      <div className="relative aspect-video bg-black">
        {poster ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={poster} alt="" className="size-full object-cover" />
        ) : <div className="grid size-full place-items-center text-xs text-white/50">YouTube requires a video</div>}
        {v && <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1 text-[11px] font-medium">{v.durationSec ? fmtDur(v.durationSec) : ""}</span>}
        {d.thumbnailUrl && <span className="absolute left-2 top-2 rounded bg-violet-600/90 px-1.5 py-0.5 text-[10px] font-medium">Custom thumbnail</span>}
      </div>
      <div className="flex gap-3 p-3">
        <Avatar d={d} />
        <div className="min-w-0">
          <div className="line-clamp-2 text-[15px] font-medium leading-snug">{d.title || "Untitled video"}</div>
          <div className="mt-0.5 text-[12px] text-[#aaa]">{d.name} · No views · Just now</div>
        </div>
      </div>
      <div className="mx-3 mb-3 rounded-xl bg-white/10 p-3 text-[13px]">
        <RichText text={d.text || "No description"} clamp={220} linkClass="text-[#3ea6ff]" />
      </div>
    </div>
  );
}

function VerticalPreview({ d, variant }: { d: PreviewData; variant: "tiktok" | "reels" | "shorts" }) {
  const poster = variant === "shorts" ? null : d.thumbnailUrl;
  return (
    <div className="relative mx-auto aspect-[9/16] w-full max-w-[300px] overflow-hidden rounded-[1.6rem] bg-black text-white shadow-2xl ring-1 ring-white/10">
      {d.media.length > 0 ? <MediaView media={d.media} className="absolute inset-0" poster={poster} /> : <div className="absolute inset-0 grid place-items-center text-xs text-white/50">Video required</div>}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/30" />
      <div className="pointer-events-none absolute left-0 right-0 top-0 flex items-center justify-center gap-4 p-3 text-[13px] font-semibold">
        {variant === "tiktok" ? <><span className="text-white/60">Following</span><span>For You</span></> : variant === "reels" ? <span className="mr-auto">Reels</span> : <span className="mr-auto flex items-center gap-1"><PlatformGlyph platform="YOUTUBE" className="size-4 text-red-500" />Shorts</span>}
      </div>
      <div className="pointer-events-none absolute bottom-16 right-2 flex flex-col items-center gap-4 text-[11px]">
        <div className="relative"><Avatar d={d} size={38} />{variant === "tiktok" && <Plus className="absolute -bottom-2 left-1/2 size-4 -translate-x-1/2 rounded-full bg-[#FE2C55] p-0.5" />}</div>
        <span className="flex flex-col items-center gap-0.5">{variant === "shorts" ? <ThumbsUp className="size-6" /> : <Heart className="size-7" fill="white" />}0</span>
        {variant === "shorts" && <ThumbsDown className="size-6" />}
        <span className="flex flex-col items-center gap-0.5"><MessageCircle className="size-6" />0</span>
        <span className="flex flex-col items-center gap-0.5">{variant === "tiktok" ? <Bookmark className="size-6" /> : <Send className="size-6" />}</span>
        <Share2 className="size-6" />
      </div>
      <div className="pointer-events-none absolute bottom-0 left-0 right-14 p-3">
        <div className="text-[14px] font-semibold">{variant === "shorts" ? `@${d.handle}` : d.handle}</div>
        {variant === "shorts" && d.title && <div className="mt-0.5 line-clamp-2 text-[13px]">{d.title}</div>}
        <RichText text={variant === "shorts" ? "" : d.text} className="mt-1 line-clamp-3 text-[12.5px] leading-snug" linkClass="font-semibold text-white" />
        {variant !== "shorts" && <div className="mt-2 flex items-center gap-1.5 text-[11px]"><Music2 className="size-3" /> Original audio · {d.name}</div>}
      </div>
      {!d.media.length && <Play className="absolute left-1/2 top-1/2 size-10 -translate-x-1/2 -translate-y-1/2 text-white/30" />}
    </div>
  );
}

export function PlatformPreview({ d }: { d: PreviewData }) {
  switch (d.platform) {
    case "FACEBOOK_PROFILE":
    case "FACEBOOK_PAGE":
      return <FacebookPreview d={d} />;
    case "INSTAGRAM":
      return <InstagramPreview d={d} />;
    case "THREADS":
      return <ThreadsPreview d={d} />;
    case "YOUTUBE":
      return <YouTubePreview d={d} />;
    case "TIKTOK":
      return <VerticalPreview d={d} variant="tiktok" />;
  }
}

export function PreviewSwitcher({ platforms, active, onChange, render }: { platforms: PlatformId[]; active: PlatformId | null; onChange: (p: PlatformId) => void; render: (p: PlatformId) => PreviewData }) {
  if (!platforms.length || !active) {
    return <div className="grid aspect-[4/5] place-items-center rounded-2xl border border-dashed border-border-strong text-center text-sm text-muted"><div><Globe2 className="mx-auto mb-2 size-6 text-subtle" />Select platforms to see live previews</div></div>;
  }
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {platforms.map((p) => (
          <button key={p} onClick={() => onChange(p)} className={cn("relative flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ring-focus", active === p ? "text-fg" : "text-muted hover:text-fg")}>
            {active === p && <motion.span layoutId="preview-pill" className="absolute inset-0 rounded-full bg-surface-3 ring-1 ring-border-strong" transition={{ type: "spring", stiffness: 420, damping: 34 }} />}
            <span className="relative"><PlatformIcon platform={p} size="xs" /></span>
            <span className="relative">{PLATFORM_META[p].short}</span>
          </button>
        ))}
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={active} initial={{ opacity: 0, y: 12, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.98 }} transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}>
          <PlatformPreview d={render(active)} />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
