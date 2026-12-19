import { PLATFORM_META, type PlatformId } from "./meta";

export function normalizeHashtag(tag: string): string {
  const clean = tag.trim().replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "");
  return clean ? `#${clean}` : "";
}

export function parseHashtags(input: string): string[] {
  const set = new Set<string>();
  for (const part of input.split(/[\s,]+/)) {
    const tag = normalizeHashtag(part);
    if (tag) set.add(tag);
  }
  return [...set];
}

/** Hashtags already written inside caption text */
export function inlineHashtags(text: string): string[] {
  return [...new Set(text.match(/#[\p{L}\p{N}_]+/gu) ?? [])];
}

export type ComposeInput = {
  caption: string;
  hashtags: string[];
  cta?: string | null;
  title?: string | null;
  description?: string | null;
  location?: string | null;
};

/**
 * Build the exact text that will be sent to a platform. Character counters in the UI use this
 * function too, so what you see is what is published.
 */
export function composeText(platform: PlatformId, input: ComposeInput): string {
  const tags = input.hashtags.map(normalizeHashtag).filter(Boolean);
  const already = new Set(inlineHashtags(input.caption).map((t) => t.toLowerCase()));
  const extra = tags.filter((t) => !already.has(t.toLowerCase()));
  const parts: string[] = [];
  const body = input.caption.trim();

  switch (platform) {
    case "THREADS": {
      // Threads supports a single topic tag per post.
      const inlineCount = already.size;
      if (body) parts.push(body);
      if (input.cta) parts.push(input.cta.trim());
      if (inlineCount === 0 && extra[0]) parts.push(extra[0]);
      return parts.join("\n\n");
    }
    case "YOUTUBE": {
      const desc = (input.description ?? input.caption).trim();
      if (desc) parts.push(desc);
      if (input.cta) parts.push(input.cta.trim());
      if (extra.length) parts.push(extra.join(" "));
      return parts.join("\n\n");
    }
    case "INSTAGRAM": {
      if (body) parts.push(body);
      if (input.cta) parts.push(input.cta.trim());
      if (extra.length) parts.push(extra.slice(0, PLATFORM_META.INSTAGRAM.hashtagMax).join(" "));
      return parts.join("\n\n");
    }
    default: {
      if (body) parts.push(body);
      if (input.cta) parts.push(input.cta.trim());
      if (extra.length) parts.push(extra.join(" "));
      return parts.join("\n\n");
    }
  }
}

export function countHashtags(platform: PlatformId, input: ComposeInput): number {
  return inlineHashtags(composeText(platform, input)).length;
}

/** Truncate on a word boundary, keeping an ellipsis. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Simple deterministic adaptation used when the user clicks "Adapt" without AI. */
export function adaptForPlatform(platform: PlatformId, input: ComposeInput): { caption: string; title?: string; hashtags: string[] } {
  const meta = PLATFORM_META[platform];
  const max = meta.hashtagMax ?? meta.hashtagRecommended ?? 10;
  const hashtags = input.hashtags.slice(0, Math.min(max, meta.hashtagRecommended ?? max));
  let caption = input.caption.trim();
  if (platform === "THREADS") caption = truncate(caption, meta.captionMax - 40);
  if (platform === "TIKTOK") caption = truncate(caption, 300);
  const title = platform === "YOUTUBE" ? truncate(input.title || caption.split("\n")[0] || "Untitled", 100) : undefined;
  return { caption, title, hashtags };
}

/** Graphemes are what users perceive as characters; platforms count roughly by code points. */
export function charCount(text: string): number {
  return [...text].length;
}
