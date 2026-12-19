import { env } from "../../env";
import { PLATFORM_META } from "../meta";
import { withQuery } from "./http";
import { graph } from "./meta-graph";
import { PublishError, type ConnectedAccount, type PlatformAdapter, type PublishContext, type PublishResult } from "./types";

const G = () => `https://graph.facebook.com/${env.meta.graphVersion}`;
const GV = () => `https://graph-video.facebook.com/${env.meta.graphVersion}`;

/**
 * Facebook Page publishing via the Pages API.
 * Personal-profile publishing is not possible (publish_actions removed in 2018) – see facebookProfileAdapter.
 */
export const facebookPageAdapter: PlatformAdapter = {
  platform: "FACEBOOK_PAGE",
  isConfigured: () => Boolean(env.meta.appId && env.meta.appSecret),

  authUrl({ state, redirectUri }) {
    return withQuery(`https://www.facebook.com/${env.meta.graphVersion}/dialog/oauth`, {
      client_id: env.meta.appId,
      redirect_uri: redirectUri,
      state,
      response_type: "code",
      scope: PLATFORM_META.FACEBOOK_PAGE.scopes.join(","),
    });
  },

  async exchangeCode({ code, redirectUri }) {
    const short = await graph<{ access_token: string }>(`${G()}/oauth/access_token`, {
      query: { client_id: env.meta.appId, client_secret: env.meta.appSecret, redirect_uri: redirectUri, code },
    });
    const long = await graph<{ access_token: string; expires_in?: number }>(`${G()}/oauth/access_token`, {
      query: { grant_type: "fb_exchange_token", client_id: env.meta.appId, client_secret: env.meta.appSecret, fb_exchange_token: short.access_token },
    });
    const perms = await graph<{ data: { permission: string; status: string }[] }>(`${G()}/me/permissions`, { query: { access_token: long.access_token } });
    const granted = perms.data.filter((p) => p.status === "granted").map((p) => p.permission);
    const pages = await graph<{ data: { id: string; name: string; access_token: string; category?: string; tasks?: string[]; picture?: { data?: { url?: string } } }[] }>(
      `${G()}/me/accounts`,
      { query: { fields: "id,name,access_token,category,tasks,picture{url}", limit: 100, access_token: long.access_token } },
    );
    if (!pages.data.length) throw new Error("No Facebook Pages were shared with AZREN. Re-run the connection and select at least one Page.");
    // Page tokens obtained from a long-lived user token do not expire.
    return pages.data.map<ConnectedAccount>((p) => ({
      platform: "FACEBOOK_PAGE",
      externalId: p.id,
      name: p.name,
      avatarUrl: p.picture?.data?.url ?? null,
      accountType: "PAGE",
      metadata: { category: p.category, tasks: p.tasks ?? [], canPublish: (p.tasks ?? []).includes("CREATE_CONTENT") },
      token: { accessToken: p.access_token, expiresAt: null, scopes: granted },
    }));
  },

  async test({ accessToken, externalId }) {
    return graph(`${G()}/${externalId}`, { query: { fields: "id,name,fan_count,link", access_token: accessToken } });
  },

  async publish(ctx) {
    const page = ctx.account.externalId;
    const token = ctx.accessToken;
    const images = ctx.media.filter((m) => m.type === "IMAGE");
    const video = ctx.media.find((m) => m.type === "VIDEO");
    let objectId: string;
    let postId: string;

    if (video) {
      const res = await graph<{ id: string }>(`${GV()}/${page}/videos`, {
        form: { file_url: await video.publicUrl(), description: ctx.text, title: ctx.title ?? undefined, access_token: token },
        timeoutMs: 120_000,
      });
      await ctx.log("Facebook accepted the video for processing", res);
      await ctx.saveState({ videoId: res.id });
      return { kind: "processing", state: { videoId: res.id }, checkAfterSec: 30, raw: res, message: "Facebook is processing the video" };
    } else if (images.length === 1) {
      const res = await graph<{ id: string; post_id?: string }>(`${G()}/${page}/photos`, {
        form: { url: await images[0].publicUrl(), message: ctx.text, access_token: token },
      });
      objectId = res.post_id ?? res.id;
      postId = objectId;
    } else if (images.length > 1) {
      const ids: string[] = [];
      for (const img of images) {
        const r = await graph<{ id: string }>(`${G()}/${page}/photos`, { form: { url: await img.publicUrl(), published: false, access_token: token } });
        ids.push(r.id);
      }
      const res = await graph<{ id: string }>(`${G()}/${page}/feed`, {
        form: { message: ctx.text, attached_media: JSON.stringify(ids.map((id) => ({ media_fbid: id }))), access_token: token },
      });
      objectId = res.id;
      postId = res.id;
    } else {
      const res = await graph<{ id: string }>(`${G()}/${page}/feed`, { form: { message: ctx.text, access_token: token } });
      objectId = res.id;
      postId = res.id;
    }
    return finish(ctx, objectId, postId);
  },

  async checkStatus(ctx) {
    const videoId = String(ctx.state.videoId ?? "");
    if (!videoId) throw new PublishError("Missing video id in publish state");
    const v = await graph<{ id: string; permalink_url?: string; status?: { video_status?: string; processing_phase?: { status?: string; errors?: { message: string }[] } } }>(
      `${G()}/${videoId}`,
      { query: { fields: "id,permalink_url,status", access_token: ctx.accessToken } },
    );
    const st = v.status?.video_status;
    if (st === "error" || v.status?.processing_phase?.status === "error") {
      throw new PublishError(`Facebook could not process the video: ${v.status?.processing_phase?.errors?.map((e) => e.message).join("; ") ?? "unknown error"}`, { raw: v });
    }
    if (st === "ready" || st === "published" || st === "live") return finish(ctx, videoId, videoId, v.permalink_url);
    return { kind: "processing", state: ctx.state, checkAfterSec: 45, raw: v, message: `Video status: ${st ?? "processing"}` };
  },

  async metrics({ accessToken, postId }) {
    const r = await graph<{ shares?: { count: number }; comments?: { summary?: { total_count: number } }; reactions?: { summary?: { total_count: number } } }>(`${G()}/${postId}`, {
      query: { fields: "shares,comments.summary(true).limit(0),reactions.summary(true).limit(0)", access_token: accessToken },
    });
    let views: number | null = null;
    try {
      const ins = await graph<{ data: { name: string; values: { value: number }[] }[] }>(`${G()}/${postId}/insights`, {
        query: { metric: "post_media_view", access_token: accessToken },
      });
      views = ins.data.find((d) => d.name === "post_media_view")?.values?.[0]?.value ?? null;
    } catch {
      views = null; // insights not available for this object / permission
    }
    return {
      likes: r.reactions?.summary?.total_count ?? null,
      comments: r.comments?.summary?.total_count ?? null,
      shares: r.shares?.count ?? 0,
      views,
      raw: r,
    };
  },
};

async function finish(ctx: PublishContext, objectId: string, postId: string, permalink?: string): Promise<PublishResult> {
  const warnings: string[] = [];
  let url = permalink ?? null;
  if (!url) {
    try {
      const p = await graph<{ permalink_url?: string }>(`${G()}/${postId}`, { query: { fields: "permalink_url", access_token: ctx.accessToken } });
      url = p.permalink_url ?? null;
    } catch {
      url = `https://www.facebook.com/${postId}`;
    }
  }
  if (ctx.firstComment?.trim()) {
    try {
      await graph(`${G()}/${objectId}/comments`, { form: { message: ctx.firstComment, access_token: ctx.accessToken } });
      await ctx.log("First comment posted");
    } catch (err) {
      warnings.push(`Post published, but the first comment failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (ctx.thumbnail) warnings.push(PLATFORM_META.FACEBOOK_PAGE.thumbnail.note);
  return { kind: "published", externalId: postId, url, warnings };
}

/** Manual workflow – Meta does not allow apps to publish to personal profiles. */
export const facebookProfileAdapter: PlatformAdapter = {
  platform: "FACEBOOK_PROFILE",
  isConfigured: () => true,
  async publish(ctx) {
    const steps = [
      "1. Download the media from this task (Download button).",
      "2. Copy the caption (Copy caption button).",
      "3. Open facebook.com or the Facebook app → What's on your mind? → paste the caption and attach the media.",
      ctx.firstComment ? "4. After posting, add your first comment (copied separately)." : null,
      "Finally, paste the post link here and click 'Mark as published'.",
    ].filter(Boolean);
    return { kind: "manual", instructions: `Facebook does not allow apps to post to personal profiles.\n${steps.join("\n")}` };
  },
};
