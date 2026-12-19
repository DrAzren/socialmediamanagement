import { env } from "../../env";
import { PLATFORM_META } from "../meta";
import { http, readJson, retryAfter, withQuery } from "./http";
import { PublishError, type PlatformAdapter, type PublishContext, type PublishResult } from "./types";

const API = "https://open.tiktokapis.com/v2";
const MB = 1024 * 1024;

export type CreatorInfo = {
  creator_username?: string;
  creator_nickname?: string;
  creator_avatar_url?: string;
  privacy_level_options: string[];
  comment_disabled: boolean;
  duet_disabled: boolean;
  stitch_disabled: boolean;
  max_video_post_duration_sec: number;
};

async function tt<T = Record<string, unknown>>(path: string, token: string, json?: unknown): Promise<T> {
  const res = await http(`${API}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=UTF-8" },
    json: json ?? {},
  });
  const body = await readJson(res);
  const error = (body.error ?? {}) as { code?: string; message?: string; log_id?: string };
  if (res.ok && (!error.code || error.code === "ok")) return (body.data ?? {}) as T;
  const code = error.code ?? `http_${res.status}`;
  const msg = `${error.message || code} (${code})`;
  if (code === "access_token_invalid" || res.status === 401) throw new PublishError(`TikTok token expired – reconnect. ${msg}`, { authExpired: true, raw: body });
  if (code === "rate_limit_exceeded" || res.status === 429) throw new PublishError(`TikTok rate limit: ${msg}`, { retryable: true, rateLimited: true, retryAfterSec: retryAfter(res) ?? 60, raw: body });
  if (code === "spam_risk_too_many_posts" || code === "spam_risk_user_banned_from_posting") {
    throw new PublishError(`TikTok blocked posting for now: ${msg}`, { retryable: code === "spam_risk_too_many_posts", retryAfterSec: 6 * 3600, raw: body });
  }
  if (code === "unaudited_client_can_only_post_to_private_accounts") {
    throw new PublishError("This TikTok app has not passed TikTok's audit yet: Direct Post only works with SELF_ONLY (private) visibility. Choose 'Only me' or use Upload as Draft.", { raw: body });
  }
  throw new PublishError(`TikTok: ${msg}`, { retryable: res.status >= 500, raw: body });
}

export async function tiktokCreatorInfo(token: string): Promise<CreatorInfo> {
  return tt<CreatorInfo>("/post/publish/creator_info/query/", token);
}

export const tiktokAdapter: PlatformAdapter = {
  platform: "TIKTOK",
  isConfigured: () => Boolean(env.tiktok.clientKey && env.tiktok.clientSecret),

  authUrl({ state, redirectUri }) {
    return withQuery("https://www.tiktok.com/v2/auth/authorize/", {
      client_key: env.tiktok.clientKey,
      scope: PLATFORM_META.TIKTOK.scopes.join(","),
      response_type: "code",
      redirect_uri: redirectUri,
      state,
    });
  },

  async exchangeCode({ code, redirectUri }) {
    const res = await http(`${API}/oauth/token/`, {
      form: { client_key: env.tiktok.clientKey, client_secret: env.tiktok.clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri },
    });
    const t = (await readJson(res)) as { access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; open_id?: string; scope?: string; error_description?: string };
    if (!res.ok || !t.access_token) throw new Error(`TikTok token exchange failed: ${t.error_description ?? res.status}`);
    const ures = await http(`${API}/user/info/?fields=open_id,avatar_url,display_name,username`, { headers: { authorization: `Bearer ${t.access_token}` } });
    const u = ((await readJson(ures)).data as { user?: { open_id: string; avatar_url?: string; display_name?: string; username?: string } })?.user;
    return [
      {
        platform: "TIKTOK",
        externalId: u?.open_id ?? t.open_id ?? "unknown",
        name: u?.display_name ?? u?.username ?? "TikTok account",
        username: u?.username ?? null,
        avatarUrl: u?.avatar_url ?? null,
        accountType: "CREATOR",
        token: {
          accessToken: t.access_token,
          refreshToken: t.refresh_token ?? null,
          expiresAt: new Date(Date.now() + (t.expires_in ?? 86400) * 1000),
          refreshExpiresAt: t.refresh_expires_in ? new Date(Date.now() + t.refresh_expires_in * 1000) : null,
          scopes: (t.scope ?? "").split(",").filter(Boolean),
        },
      },
    ];
  },

  async refresh(token) {
    if (!token.refreshToken) throw new PublishError("No TikTok refresh token – reconnect.", { authExpired: true });
    const res = await http(`${API}/oauth/token/`, {
      form: { client_key: env.tiktok.clientKey, client_secret: env.tiktok.clientSecret, grant_type: "refresh_token", refresh_token: token.refreshToken },
    });
    const t = (await readJson(res)) as { access_token?: string; refresh_token?: string; expires_in?: number; refresh_expires_in?: number; error_description?: string };
    if (!res.ok || !t.access_token) throw new PublishError(`TikTok refresh failed (${t.error_description ?? res.status}) – reconnect.`, { authExpired: true });
    return {
      accessToken: t.access_token,
      refreshToken: t.refresh_token ?? token.refreshToken,
      expiresAt: new Date(Date.now() + (t.expires_in ?? 86400) * 1000),
      refreshExpiresAt: t.refresh_expires_in ? new Date(Date.now() + t.refresh_expires_in * 1000) : token.refreshExpiresAt,
    };
  },

  async test({ accessToken }) {
    return (await tiktokCreatorInfo(accessToken)) as unknown as Record<string, unknown>;
  },

  async publish(ctx) {
    const video = ctx.media.find((m) => m.type === "VIDEO");
    if (!video) throw new PublishError("TikTok requires a video.");
    const s = ctx.settings as {
      mode?: "DIRECT" | "DRAFT";
      privacyLevel?: string;
      disableComment?: boolean;
      disableDuet?: boolean;
      disableStitch?: boolean;
      coverTimestampMs?: number;
      brandContent?: boolean;
      brandOrganic?: boolean;
      isAigc?: boolean;
    };
    const mode = s.mode ?? "DIRECT";
    const size = video.sizeBytes;
    const chunkSize = size <= 64 * MB ? size : 10 * MB;
    const total = size <= 64 * MB ? 1 : Math.floor(size / chunkSize);
    const source_info = { source: "FILE_UPLOAD", video_size: size, chunk_size: chunkSize, total_chunk_count: total };

    let init: { publish_id: string; upload_url: string };
    if (mode === "DIRECT") {
      // TikTok requires querying creator info right before posting and using one of the returned privacy options.
      const info = await tiktokCreatorInfo(ctx.accessToken);
      if (!s.privacyLevel || !info.privacy_level_options.includes(s.privacyLevel)) {
        throw new PublishError(`Privacy "${s.privacyLevel ?? "none"}" is not allowed for this creator. Options: ${info.privacy_level_options.join(", ")}`);
      }
      if (video.durationSec && video.durationSec > info.max_video_post_duration_sec) {
        throw new PublishError(`Video is longer than this creator's limit of ${info.max_video_post_duration_sec}s.`);
      }
      init = await tt("/post/publish/video/init/", ctx.accessToken, {
        post_info: {
          title: ctx.text.slice(0, 2200),
          privacy_level: s.privacyLevel,
          disable_comment: Boolean(s.disableComment || info.comment_disabled),
          disable_duet: Boolean(s.disableDuet || info.duet_disabled),
          disable_stitch: Boolean(s.disableStitch || info.stitch_disabled),
          video_cover_timestamp_ms: typeof s.coverTimestampMs === "number" ? Math.round(s.coverTimestampMs) : 1000,
          brand_content_toggle: Boolean(s.brandContent),
          brand_organic_toggle: Boolean(s.brandOrganic),
          is_aigc: Boolean(s.isAigc),
        },
        source_info,
      });
    } else {
      init = await tt("/post/publish/inbox/video/init/", ctx.accessToken, { source_info });
    }
    await ctx.saveState({ publishId: init.publish_id, mode });
    await ctx.log(`TikTok ${mode === "DIRECT" ? "Direct Post" : "draft upload"} initialised`, { publishId: init.publish_id, chunks: total });

    for (let i = 0; i < total; i++) {
      const start = i * chunkSize;
      const end = i === total - 1 ? size - 1 : start + chunkSize - 1;
      const chunk = await video.readRange(start, end);
      const r = await http(init.upload_url, {
        method: "PUT",
        body: new Uint8Array(chunk),
        headers: { "content-type": video.mimeType === "video/quicktime" ? "video/quicktime" : video.mimeType, "content-length": String(chunk.length), "content-range": `bytes ${start}-${end}/${size}` },
        timeoutMs: 300_000,
      });
      if (!r.ok && r.status !== 206) throw new PublishError(`TikTok chunk upload ${i + 1}/${total} failed: HTTP ${r.status}`, { retryable: r.status >= 500 });
    }
    return { kind: "processing", state: { publishId: init.publish_id, mode }, checkAfterSec: 15, message: "Uploaded – TikTok is processing" };
  },

  async checkStatus(ctx: PublishContext): Promise<PublishResult> {
    const publishId = String(ctx.state.publishId ?? "");
    const d = await tt<{ status: string; fail_reason?: string; publicaly_available_post_id?: (string | number)[] }>("/post/publish/status/fetch/", ctx.accessToken, { publish_id: publishId });
    if (d.status === "FAILED") throw new PublishError(`TikTok failed to publish: ${d.fail_reason ?? "unknown reason"}`, { raw: d });
    if (d.status === "SEND_TO_USER_INBOX") {
      return {
        kind: "manual",
        externalId: publishId,
        raw: d,
        instructions: "The video was delivered to your TikTok inbox as a draft. Open the TikTok app → Inbox/notifications → tap the upload notification, finish editing and post it. Then paste the link here and mark the task as published.",
      };
    }
    if (d.status === "PUBLISH_COMPLETE") {
      const id = d.publicaly_available_post_id?.[0];
      const username = (ctx.account.metadata as { username?: string } | null)?.username;
      const warnings = id ? [] : ["TikTok confirmed the post but returned no public post id (private/limited visibility) – link unavailable."];
      return { kind: "published", externalId: id ? String(id) : publishId, url: id && username ? `https://www.tiktok.com/@${username}/video/${id}` : null, raw: d, warnings };
    }
    return { kind: "processing", state: ctx.state, checkAfterSec: 20, raw: d, message: `TikTok status: ${d.status}` };
  },

  async metrics({ accessToken, postId }) {
    const d = await tt<{ videos?: { id: string; view_count?: number; like_count?: number; comment_count?: number; share_count?: number }[] }>(
      "/video/query/?fields=id,view_count,like_count,comment_count,share_count",
      accessToken,
      { filters: { video_ids: [postId] } },
    );
    const v = d.videos?.[0];
    return { views: v?.view_count ?? null, likes: v?.like_count ?? null, comments: v?.comment_count ?? null, shares: v?.share_count ?? null, raw: d };
  },
};
