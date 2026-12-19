import type { PlatformId } from "../meta";
import { facebookPageAdapter, facebookProfileAdapter } from "./facebook";
import { instagramAdapter } from "./instagram";
import { threadsAdapter } from "./threads";
import { tiktokAdapter } from "./tiktok";
import type { PlatformAdapter } from "./types";
import { youtubeAdapter } from "./youtube";

/** Adapter registry – add a new platform by implementing PlatformAdapter and registering it here. */
export const adapters: Record<PlatformId, PlatformAdapter> = {
  FACEBOOK_PROFILE: facebookProfileAdapter,
  FACEBOOK_PAGE: facebookPageAdapter,
  INSTAGRAM: instagramAdapter,
  THREADS: threadsAdapter,
  YOUTUBE: youtubeAdapter,
  TIKTOK: tiktokAdapter,
};

export function adapterFor(platform: PlatformId): PlatformAdapter {
  return adapters[platform];
}

/** URL path segment used by OAuth routes */
export const OAUTH_SLUG: Record<string, PlatformId> = {
  facebook: "FACEBOOK_PAGE",
  instagram: "INSTAGRAM",
  threads: "THREADS",
  youtube: "YOUTUBE",
  tiktok: "TIKTOK",
};

export * from "./types";
