import { env } from "../../env";
import { PLATFORM_META } from "../meta";
import { http, readJson, retryAfter, withQuery } from "./http";
import { PublishError, type PlatformAdapter, type PublishContext } from "./types";

const API = "https://www.googleapis.com/youtube/v3";
const UPLOAD = "https://www.googleapis.com/upload/youtube/v3";
const CHUNK = 8 * 1024 * 1024; // multiple of 256 KiB as required for resumable uploads

async function yt<T = Record<string, unknown>>(url: string, token: string, init: Parameters<typeof http>[1] = {}): Promise<{ res: Response; body: T }> {
  const res = await http(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  if (res.ok || res.status === 308) return { res, body: (await readJson(res)) as T };
  const body = await readJson(res);
  const err = (body.error ?? {}) as { message?: string; errors?: { reason?: string }[] };
  const reason = err.errors?.[0]?.reason ?? "";
  const msg = err.message ?? `HTTP ${res.status}`;
  if (res.status === 401) throw new PublishError(`Google token expired or revoked – reconnect YouTube. (${msg})`, { authExpired: true, raw: body });
  if (reason === "quotaExceeded" || reason === "rateLimitExceeded" || reason === "userRateLimitExceeded" || res.status === 429) {
    throw new PublishError(`YouTube quota/rate limit reached: ${msg}`, { retryable: true, rateLimited: true, retryAfterSec: retryAfter(res) ?? (reason === "quotaExceeded" ? 6 * 3600 : 900), raw: body });
  }
  if (reason === "uploadLimitExceeded") throw new PublishError(`YouTube daily upload limit for this channel reached: ${msg}`, { retryable: true, retryAfterSec: 12 * 3600, raw: body });
  throw new PublishError(`YouTube: ${msg}${reason ? ` (${reason})` : ""}`, { retryable: res.status >= 500, raw: body });
}

export const youtubeAdapter: PlatformAdapter = {
  platform: "YOUTUBE",
  usesPkce: true,
  isConfigured: () => Boolean(env.google.clientId && env.google.clientSecret),

  authUrl({ state, redirectUri, codeChallenge }) {
    return withQuery("https://accounts.google.com/o/oauth2/v2/auth", {
      client_id: env.google.clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: PLATFORM_META.YOUTUBE.scopes.join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256",
    });
  },

  async exchangeCode({ code, redirectUri, codeVerifier }) {
    const res = await http("https://oauth2.googleapis.com/token", {
      form: { code, client_id: env.google.clientId, client_secret: env.google.clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code", code_verifier: codeVerifier },
    });
    const t = (await readJson(res)) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error_description?: string };
    if (!res.ok || !t.access_token) throw new Error(`Google token exchange failed: ${t.error_description ?? res.status}`);
    const { body } = await yt<{ items?: { id: string; snippet: { title: string; customUrl?: string; thumbnails?: { default?: { url: string } } }; status?: { longUploadsStatus?: string } }[] }>(
      `${API}/channels?part=snippet,status&mine=true`,
      t.access_token,
    );
    if (!body.items?.length) throw new Error("This Google account has no YouTube channel. Create a channel first.");
    return body.items.map((ch) => ({
      platform: "YOUTUBE" as const,
      externalId: ch.id,
      name: ch.snippet.title,
      username: ch.snippet.customUrl ?? null,
      avatarUrl: ch.snippet.thumbnails?.default?.url ?? null,
      accountType: "CHANNEL",
      metadata: { longUploadsStatus: ch.status?.longUploadsStatus },
      token: {
        accessToken: t.access_token!,
        refreshToken: t.refresh_token ?? null,
        expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000),
        scopes: (t.scope ?? "").split(" ").filter(Boolean),
      },
    }));
  },

  async refresh(token) {
    if (!token.refreshToken) throw new PublishError("No refresh token stored – reconnect YouTube.", { authExpired: true });
    const res = await http("https://oauth2.googleapis.com/token", {
      form: { client_id: env.google.clientId, client_secret: env.google.clientSecret, refresh_token: token.refreshToken, grant_type: "refresh_token" },
    });
    const t = (await readJson(res)) as { access_token?: string; expires_in?: number; error?: string };
    if (!res.ok || !t.access_token) throw new PublishError(`Google token refresh failed (${t.error ?? res.status}) – reconnect YouTube.`, { authExpired: true });
    return { accessToken: t.access_token, refreshToken: token.refreshToken, expiresAt: new Date(Date.now() + (t.expires_in ?? 3600) * 1000) };
  },

  async test({ accessToken }) {
    const { body } = await yt(`${API}/channels?part=snippet,statistics&mine=true`, accessToken);
    return body;
  },

  async publish(ctx) {
    const video = ctx.media.find((m) => m.type === "VIDEO");
    if (!video) throw new PublishError("YouTube requires a video.");
    const s = ctx.settings as { privacyStatus?: string; categoryId?: string; madeForKids?: boolean; notifySubscribers?: boolean; containsSyntheticMedia?: boolean };
    const privacy = s.privacyStatus ?? "private";
    const tags = ctx.hashtags.map((h) => h.replace(/^#/, "")).filter(Boolean).slice(0, 30);
    const metadata = {
      snippet: { title: (ctx.title ?? "").slice(0, 100) || "Untitled", description: ctx.text.slice(0, 5000), tags, categoryId: s.categoryId ?? "22" },
      status: { privacyStatus: privacy, selfDeclaredMadeForKids: Boolean(s.madeForKids), containsSyntheticMedia: Boolean(s.containsSyntheticMedia) },
    };
    const init = await yt(
      withQuery(`${UPLOAD}/videos`, { uploadType: "resumable", part: "snippet,status", notifySubscribers: s.notifySubscribers === false ? "false" : "true" }),
      ctx.accessToken,
      { method: "POST", json: metadata, headers: { "x-upload-content-length": String(video.sizeBytes), "x-upload-content-type": video.mimeType } },
    );
    const session = init.res.headers.get("location");
    if (!session) throw new PublishError("YouTube did not return an upload session URL", { retryable: true });
    await ctx.log("YouTube resumable upload session opened", { size: video.sizeBytes });

    let offset = 0;
    type UploadResult = { id?: string; status?: { privacyStatus?: string; uploadStatus?: string } };
    let result: UploadResult | null = null;
    while (offset < video.sizeBytes) {
      const end = Math.min(offset + CHUNK, video.sizeBytes) - 1;
      const chunk = await video.readRange(offset, end);
      const r = await http(session, {
        method: "PUT",
        body: new Uint8Array(chunk),
        headers: { authorization: `Bearer ${ctx.accessToken}`, "content-length": String(chunk.length), "content-range": `bytes ${offset}-${end}/${video.sizeBytes}`, "content-type": video.mimeType },
        timeoutMs: 300_000,
      });
      if (r.status === 308) {
        const range = r.headers.get("range");
        offset = range ? Number(range.split("-")[1]) + 1 : end + 1;
        continue;
      }
      const body = await readJson(r);
      if (!r.ok) throw new PublishError(`YouTube upload failed: ${JSON.stringify(body).slice(0, 300)}`, { retryable: r.status >= 500, raw: body });
      result = body as UploadResult;
      break;
    }
    const videoId = result?.id;
    if (!videoId) throw new PublishError("YouTube upload finished without a video id", { raw: result });
    await ctx.saveState({ videoId });

    const warnings: string[] = [];
    if (result?.status?.privacyStatus && result.status.privacyStatus !== privacy) {
      warnings.push(`YouTube set visibility to "${result.status.privacyStatus}" instead of "${privacy}". Unverified API projects can only upload private videos until Google's audit is passed.`);
    }
    if (ctx.thumbnail) {
      try {
        await yt(withQuery(`${UPLOAD}/thumbnails/set`, { videoId, uploadType: "media" }), ctx.accessToken, {
          method: "POST",
          body: new Uint8Array(await ctx.thumbnail.get()),
          headers: { "content-type": ctx.thumbnail.mimeType },
        });
        await ctx.log("Custom thumbnail uploaded with thumbnails.set");
      } catch (err) {
        warnings.push(`Custom thumbnail was NOT applied: ${err instanceof Error ? err.message : String(err)} (custom thumbnails require a verified channel).`);
      }
    }
    return { kind: "processing", state: { videoId, warnings }, checkAfterSec: 60, raw: result, message: "Uploaded – YouTube is processing the video" };
  },

  async checkStatus(ctx: PublishContext) {
    const videoId = String(ctx.state.videoId ?? "");
    const { body } = await yt<{ items?: { id: string; status: { uploadStatus: string; failureReason?: string; rejectionReason?: string; privacyStatus: string } }[] }>(
      `${API}/videos?part=status&id=${encodeURIComponent(videoId)}`,
      ctx.accessToken,
    );
    const v = body.items?.[0];
    if (!v) throw new PublishError("Uploaded video no longer exists on YouTube (deleted?)", { raw: body });
    const st = v.status.uploadStatus;
    if (st === "failed" || st === "rejected" || st === "deleted") {
      throw new PublishError(`YouTube ${st} the video: ${v.status.failureReason ?? v.status.rejectionReason ?? "no reason given"}`, { raw: body });
    }
    if (st === "processed") {
      const short = ctx.contentType === "SHORT_VIDEO";
      return {
        kind: "published",
        externalId: videoId,
        url: short ? `https://www.youtube.com/shorts/${videoId}` : `https://www.youtube.com/watch?v=${videoId}`,
        raw: body,
        warnings: (ctx.state.warnings as string[] | undefined) ?? [],
      };
    }
    return { kind: "processing", state: ctx.state, checkAfterSec: 90, raw: body, message: `YouTube status: ${st}` };
  },

  async metrics({ accessToken, postId }) {
    const { body } = await yt<{ items?: { statistics?: { viewCount?: string; likeCount?: string; commentCount?: string } }[] }>(
      `${API}/videos?part=statistics&id=${encodeURIComponent(postId)}`,
      accessToken,
    );
    const st = body.items?.[0]?.statistics;
    const n = (x?: string) => (x === undefined ? null : Number(x));
    return { views: n(st?.viewCount), likes: n(st?.likeCount), comments: n(st?.commentCount), shares: null, raw: body };
  },
};
