import { PLATFORM_META, PLATFORMS, type ContentTypeId, type PlatformId } from "@/lib/platforms/meta";
import { adaptForPlatform, composeText, countHashtags, charCount } from "@/lib/platforms/format";
import { validatePlatform, type Issue } from "@/lib/platforms/validate";
import type { Asset, Post } from "@/lib/client/types";
import { toMYLocal } from "@/lib/time";

export type Override = {
  synced: boolean;
  title: string;
  caption: string;
  description: string;
  hashtags: string[];
  firstComment: string;
  settings: Record<string, unknown>;
  accountId: string | null;
  thumbnailId: string | null;
  thumbnailUrl: string | null;
};

export type ComposerState = {
  id: string | null;
  status: string;
  title: string;
  caption: string;
  description: string;
  hashtags: string[];
  cta: string;
  location: string;
  firstComment: string;
  contentType: ContentTypeId;
  contentTypeAuto: boolean;
  media: Asset[];
  platforms: PlatformId[];
  overrides: Record<PlatformId, Override>;
  scheduledLocal: string;
  locked: Partial<Record<PlatformId, boolean>>;
  dirty: boolean;
};

export const DEFAULT_SETTINGS: Partial<Record<PlatformId, Record<string, unknown>>> = {
  TIKTOK: { mode: "DIRECT", privacyLevel: "", disableComment: false, disableDuet: false, disableStitch: false, brandContent: false, brandOrganic: false, isAigc: false, consent: false },
  YOUTUBE: { privacyStatus: "private", categoryId: "22", madeForKids: false, notifySubscribers: true, containsSyntheticMedia: false },
  INSTAGRAM: { shareToFeed: true },
};

export function emptyOverride(p: PlatformId): Override {
  return { synced: true, title: "", caption: "", description: "", hashtags: [], firstComment: "", settings: { ...(DEFAULT_SETTINGS[p] ?? {}) }, accountId: null, thumbnailId: null, thumbnailUrl: null };
}

export function initialState(defaults?: { platforms?: string[]; scheduledLocal?: string }): ComposerState {
  return {
    id: null,
    status: "DRAFT",
    title: "",
    caption: "",
    description: "",
    hashtags: [],
    cta: "",
    location: "",
    firstComment: "",
    contentType: "TEXT",
    contentTypeAuto: true,
    media: [],
    platforms: (defaults?.platforms ?? []).filter((p): p is PlatformId => (PLATFORMS as readonly string[]).includes(p)),
    overrides: Object.fromEntries(PLATFORMS.map((p) => [p, emptyOverride(p)])) as Record<PlatformId, Override>,
    scheduledLocal: defaults?.scheduledLocal ?? "",
    locked: {},
    dirty: false,
  };
}

export function fromPost(post: Post): ComposerState {
  const s = initialState();
  s.id = post.id;
  s.status = post.status;
  s.title = post.title ?? "";
  s.caption = post.caption;
  s.description = post.description ?? "";
  s.hashtags = post.hashtags;
  s.cta = post.cta ?? "";
  s.location = post.location ?? "";
  s.firstComment = post.firstComment ?? "";
  s.contentType = post.contentType as ContentTypeId;
  s.contentTypeAuto = false;
  s.media = post.media;
  s.scheduledLocal = post.scheduledAt ? toMYLocal(post.scheduledAt) : "";
  s.platforms = post.platforms.filter((t) => t.enabled).map((t) => t.platform as PlatformId);
  for (const t of post.platforms) {
    const p = t.platform as PlatformId;
    const synced = t.caption === post.caption && JSON.stringify(t.hashtags) === JSON.stringify(syncedHashtags(p, post.hashtags)) && (t.title ?? "") === syncedTitle(p, post.title ?? "", post.caption) && (t.description ?? "") === (post.description ?? "") && (t.firstComment ?? "") === (post.firstComment ?? "");
    s.overrides[p] = {
      synced,
      title: t.title ?? "",
      caption: t.caption,
      description: t.description ?? "",
      hashtags: t.hashtags,
      firstComment: t.firstComment ?? "",
      settings: { ...(DEFAULT_SETTINGS[p] ?? {}), ...t.settings },
      accountId: t.accountId,
      thumbnailId: t.thumbnailId,
      thumbnailUrl: t.thumbnailUrl,
    };
    s.locked[p] = t.locked;
  }
  return s;
}

export function syncedHashtags(p: PlatformId, tags: string[]) {
  const max = PLATFORM_META[p].hashtagMax;
  return max ? tags.slice(0, max) : tags;
}
export function syncedTitle(p: PlatformId, title: string, caption: string) {
  if (p !== "YOUTUBE") return title;
  return adaptForPlatform("YOUTUBE", { caption, hashtags: [], title }).title ?? "";
}

export type Effective = { title: string; caption: string; description: string; hashtags: string[]; firstComment: string };

export function effective(s: ComposerState, p: PlatformId): Effective {
  const o = s.overrides[p];
  if (!o.synced) return { title: o.title, caption: o.caption, description: o.description, hashtags: o.hashtags, firstComment: o.firstComment };
  return {
    title: syncedTitle(p, s.title, s.caption),
    caption: s.caption,
    description: s.description,
    hashtags: syncedHashtags(p, s.hashtags),
    firstComment: PLATFORM_META[p].firstComment ? s.firstComment : "",
  };
}

export function finalText(s: ComposerState, p: PlatformId) {
  const e = effective(s, p);
  return composeText(p, { caption: e.caption, hashtags: e.hashtags, cta: s.cta, description: e.description || null, title: e.title });
}

export function counters(s: ComposerState, p: PlatformId) {
  const e = effective(s, p);
  const input = { caption: e.caption, hashtags: e.hashtags, cta: s.cta, description: e.description || null, title: e.title };
  return { chars: charCount(composeText(p, input)), hashtags: countHashtags(p, input), titleChars: charCount(e.title) };
}

export function issuesFor(s: ComposerState, p: PlatformId): Issue[] {
  const e = effective(s, p);
  const o = s.overrides[p];
  return validatePlatform({
    platform: p,
    contentType: s.contentType,
    media: s.media.map((m) => ({ type: m.type as "IMAGE" | "VIDEO", mimeType: m.mimeType, sizeBytes: m.sizeBytes, width: m.width, height: m.height, durationSec: m.durationSec, name: m.name })),
    caption: e.caption,
    hashtags: e.hashtags,
    cta: s.cta || null,
    title: e.title || null,
    description: e.description || null,
    firstComment: e.firstComment || null,
    settings: o.settings,
    hasThumbnail: Boolean(o.thumbnailId),
  });
}

export function deriveContentType(media: Asset[]): ContentTypeId {
  if (!media.length) return "TEXT";
  const videos = media.filter((m) => m.type === "VIDEO");
  if (videos.length) {
    const v = videos[0];
    const vertical = v.width && v.height ? v.height > v.width : false;
    return vertical && (v.durationSec ?? 0) <= 180 ? "SHORT_VIDEO" : "VIDEO";
  }
  return media.length > 1 ? "CAROUSEL" : "IMAGE";
}

export function toInput(s: ComposerState) {
  return {
    title: s.title || null,
    caption: s.caption,
    description: s.description || null,
    hashtags: s.hashtags,
    cta: s.cta || null,
    location: s.location || null,
    firstComment: s.firstComment || null,
    contentType: s.contentType,
    mediaIds: s.media.map((m) => m.id),
    platforms: PLATFORMS.filter((p) => s.platforms.includes(p) || s.locked[p]).map((p) => {
      const e = effective(s, p);
      const o = s.overrides[p];
      const { consent: _consent, ...settings } = o.settings;
      return {
        platform: p,
        enabled: s.platforms.includes(p),
        accountId: o.accountId,
        title: e.title || null,
        caption: e.caption,
        description: e.description || null,
        hashtags: e.hashtags,
        firstComment: e.firstComment || null,
        settings,
        thumbnailId: o.thumbnailId,
      };
    }),
  };
}

export type Action =
  | { type: "set"; patch: Partial<ComposerState> }
  | { type: "override"; platform: PlatformId; patch: Partial<Override> }
  | { type: "settings"; platform: PlatformId; patch: Record<string, unknown> }
  | { type: "togglePlatform"; platform: PlatformId }
  | { type: "customize"; platform: PlatformId }
  | { type: "resync"; platform: PlatformId }
  | { type: "media"; media: Asset[] }
  | { type: "load"; state: ComposerState }
  | { type: "saved"; id: string; status: string };

export function reducer(s: ComposerState, a: Action): ComposerState {
  switch (a.type) {
    case "set":
      return { ...s, ...a.patch, dirty: true };
    case "override":
      return { ...s, overrides: { ...s.overrides, [a.platform]: { ...s.overrides[a.platform], ...a.patch } }, dirty: true };
    case "settings":
      return { ...s, overrides: { ...s.overrides, [a.platform]: { ...s.overrides[a.platform], settings: { ...s.overrides[a.platform].settings, ...a.patch } } }, dirty: true };
    case "togglePlatform": {
      if (s.locked[a.platform]) return s;
      const on = s.platforms.includes(a.platform);
      return { ...s, platforms: on ? s.platforms.filter((p) => p !== a.platform) : PLATFORMS.filter((p) => p === a.platform || s.platforms.includes(p)), dirty: true };
    }
    case "customize": {
      // Seed the platform's own editor with the current master content, adapted to its rules.
      const e = effective(s, a.platform);
      const adapted = adaptForPlatform(a.platform, { caption: s.caption, hashtags: s.hashtags, title: s.title });
      return reducer(s, { type: "override", platform: a.platform, patch: { synced: false, title: e.title || adapted.title || "", caption: adapted.caption, description: e.description, hashtags: adapted.hashtags, firstComment: e.firstComment } });
    }
    case "resync":
      return reducer(s, { type: "override", platform: a.platform, patch: { synced: true } });
    case "media": {
      const contentType = s.contentTypeAuto ? deriveContentType(a.media) : s.contentType;
      return { ...s, media: a.media, contentType, dirty: true };
    }
    case "load":
      return a.state;
    case "saved":
      return { ...s, id: a.id, status: a.status, dirty: false };
  }
}
