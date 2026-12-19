import * as React from "react";
import { cn } from "@/lib/client/cn";
import { PLATFORM_META, type PlatformId } from "@/lib/platforms/meta";

/** Simple monochrome brand glyphs (drawn for this app, rendered on a brand-coloured tile). */
const GLYPHS: Record<string, React.ReactNode> = {
  facebook: <path d="M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.6c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1v1.9H8v3.2h2.6V22h3.4v-10.3h2.7l.4-3.2H14z" />,
  instagram: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="17.2" cy="6.8" r="1.2" />
    </>
  ),
  threads: (
    <path d="M16.6 11.2c-.1 0-.2-.1-.3-.1-.2-3-1.8-4.7-4.5-4.7h-.1c-1.6 0-3 .7-3.8 2l1.5 1c.6-.9 1.6-1.1 2.3-1.1 1 0 1.7.3 2.2.9.3.4.6 1 .7 1.7-.8-.1-1.6-.2-2.5-.1-2.5.1-4.2 1.6-4.1 3.7.1 1.1.6 2 1.5 2.6.8.5 1.8.8 2.9.7 1.4-.1 2.5-.6 3.3-1.6.6-.7.9-1.7 1.1-2.9.7.4 1.2 1 1.4 1.6.4 1.1.4 2.9-1 4.3-1.3 1.3-2.8 1.8-5.1 1.8-2.6 0-4.5-.8-5.8-2.4-1.2-1.5-1.8-3.6-1.8-6.4s.6-4.9 1.8-6.4c1.3-1.6 3.2-2.4 5.8-2.4s4.6.8 5.9 2.4c.6.8 1.1 1.8 1.4 2.9l1.8-.5c-.4-1.4-1-2.6-1.8-3.6C17.6 2.3 15.1 1.3 12 1.3S6.5 2.3 4.8 4.4C3.3 6.3 2.5 8.9 2.5 12s.8 5.7 2.3 7.6c1.7 2.1 4.2 3.1 7.3 3.1 2.8 0 4.7-.7 6.3-2.3 2.1-2.1 2-4.8 1.3-6.4-.5-1.2-1.6-2.1-3.1-2.8zm-4.5 4.4c-1.1.1-2.2-.4-2.3-1.4 0-.8.6-1.6 2.3-1.7h.6c.6 0 1.2.1 1.8.2-.2 2.4-1.3 2.9-2.4 2.9z" />
  ),
  youtube: <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3-5.2 3z" />,
  tiktok: <path d="M16.6 2h-3.3v13.3a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .8.1V9.1a6.3 6.3 0 1 0 5.4 6.2V8.7a7.6 7.6 0 0 0 4.4 1.4V6.8a4.4 4.4 0 0 1-4.4-4.4z" />,
};

const KEY: Record<PlatformId, keyof typeof GLYPHS> = {
  FACEBOOK_PROFILE: "facebook",
  FACEBOOK_PAGE: "facebook",
  INSTAGRAM: "instagram",
  THREADS: "threads",
  YOUTUBE: "youtube",
  TIKTOK: "tiktok",
};

export function PlatformGlyph({ platform, className }: { platform: PlatformId; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn("size-4", className)} aria-hidden>
      {GLYPHS[KEY[platform]]}
    </svg>
  );
}

export function PlatformIcon({ platform, size = "md", className, ring }: { platform: PlatformId; size?: "xs" | "sm" | "md" | "lg"; className?: string; ring?: boolean }) {
  const m = PLATFORM_META[platform];
  const s = { xs: "size-5 rounded-md [&_svg]:size-3", sm: "size-6 rounded-md [&_svg]:size-3.5", md: "size-8 rounded-lg [&_svg]:size-4", lg: "size-11 rounded-xl [&_svg]:size-5" }[size];
  const bg = platform === "THREADS" || platform === "TIKTOK" ? "bg-gradient-to-br from-zinc-800 to-black ring-1 ring-white/15" : cn("bg-gradient-to-br", m.gradient);
  return (
    <span title={m.name} className={cn("relative inline-grid shrink-0 place-items-center text-white shadow-sm", s, bg, ring && "ring-2 ring-bg", className)}>
      <PlatformGlyph platform={platform} />
      {platform === "FACEBOOK_PROFILE" && <span className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-orange-400 ring-2 ring-bg" title="Manual publishing" />}
    </span>
  );
}

export function PlatformStack({ platforms, size = "sm", max = 6 }: { platforms: PlatformId[]; size?: "xs" | "sm"; max?: number }) {
  return (
    <span className="flex -space-x-1.5">
      {platforms.slice(0, max).map((p) => <PlatformIcon key={p} platform={p} size={size} ring />)}
      {platforms.length > max && <span className="grid size-6 place-items-center rounded-md bg-surface-3 text-[10px] ring-2 ring-bg">+{platforms.length - max}</span>}
    </span>
  );
}
