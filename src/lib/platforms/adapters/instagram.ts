import { env } from "../../env";
import { PLATFORM_META } from "../meta";
import { http, readJson, sleep, withQuery } from "./http";
import { graph } from "./meta-graph";
import { PublishError, type PlatformAdapter, type PublishContext, type PublishResult } from "./types";

const V = () => env.meta.graphVersion;
const IG = () => `https://graph.instagram.com/${V()}`;

/** Instagram API with Instagram Login (professional accounts only). */
export const instagramAdapter: PlatformAdapter = {
  platform: "INSTAGRAM",
  isConfigured: () => Boolean(env.instagram.appId && env.instagram.appSecret),

  authUrl({ state, redirectUri }) {
    return withQuery("https://www.instagram.com/oauth/authorize", {
      client_id: env.instagram.appId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: PLATFORM_META.INSTAGRAM.scopes.join(","),
      state,
    });
  },

  async exchangeCode({ code, redirectUri }) {
    const res = await http("https://api.instagram.com/oauth/access_token", {
      form: { client_id: env.instagram.appId, client_secret: env.instagram.appSecret, grant_type: "authorization_code", redirect_uri: redirectUri, code: code.replace(/#_$/, "") },
    });
    const body = await readJson(res);
    const first = (Array.isArray(body.data) ? body.data[0] : body) as { access_token?: string; permissions?: string | string[] };
    if (!res.ok || !first?.access_token) throw new Error(`Instagram token exchange failed: ${JSON.stringify(body).slice(0, 300)}`);
    const long = await graph<{ access_token: string; expires_in: number }>("https://graph.instagram.com/access_token", {
      query: { grant_type: "ig_exchange_token", client_secret: env.instagram.appSecret, access_token: first.access_token },
    });
    const me = await graph<{ user_id: string; id: string; username: string; name?: string; account_type?: string; profile_picture_url?: string }>(`${IG()}/me`, {
      query: { fields: "user_id,username,name,account_type,profile_picture_url", access_token: long.access_token },
    });
    const perms = Array.isArray(first.permissions) ? first.permissions : String(first.permissions ?? "").split(",").filter(Boolean);
    return [
      {
        platform: "INSTAGRAM",
        externalId: String(me.user_id ?? me.id),
        name: me.name || me.username,
        username: me.username,
        avatarUrl: me.profile_picture_url ?? null,
        accountType: me.account_type ?? null,
        metadata: { appScopedId: me.id, canPublish: me.account_type === "BUSINESS" || me.account_type === "MEDIA_CREATOR" },
        token: { accessToken: long.access_token, expiresAt: new Date(Date.now() + long.expires_in * 1000), scopes: perms },
      },
    ];
  },

  async refresh(token) {
    const r = await graph<{ access_token: string; expires_in: number }>("https://graph.instagram.com/refresh_access_token", {
      query: { grant_type: "ig_refresh_token", access_token: token.accessToken },
    });
    return { accessToken: r.access_token, expiresAt: new Date(Date.now() + r.expires_in * 1000) };
  },

  async test({ accessToken }) {
    return graph(`${IG()}/me`, { query: { fields: "user_id,username,account_type,media_count", access_token: accessToken } });
  },

  async publish(ctx) {
    const type = ctx.account.accountType;
    if (type && type !== "BUSINESS" && type !== "MEDIA_CREATOR") {
      return {
        kind: "manual",
        instructions: "This Instagram account is a personal account. Instagram only allows API publishing for professional (Business or Creator) accounts. Switch to a professional account in Instagram settings, or post manually: download the media, copy the caption and publish in the Instagram app, then mark this task as published.",
      };
    }
    const user = ctx.account.externalId;
    const token = ctx.accessToken;
    const images = ctx.media.filter((m) => m.type === "IMAGE");
    const video = ctx.media.find((m) => m.type === "VIDEO");
    let containerId: string;

    if (video) {
      const body: Record<string, string | boolean | undefined> = {
        media_type: "REELS",
        video_url: await video.publicUrl(),
        caption: ctx.text,
        share_to_feed: ctx.settings.shareToFeed === false ? false : true,
        access_token: token,
      };
      if (ctx.thumbnail) body.cover_url = await ctx.thumbnail.publicUrl();
      else if (typeof ctx.settings.coverTimestampMs === "number") body.thumb_offset = String(ctx.settings.coverTimestampMs);
      const r = await graph<{ id: string }>(`${IG()}/${user}/media`, { form: body });
      containerId = r.id;
    } else if (images.length > 1) {
      const children: string[] = [];
      for (const img of images) {
        const c = await graph<{ id: string }>(`${IG()}/${user}/media`, { form: { image_url: await img.publicUrl(), is_carousel_item: true, access_token: token } });
        children.push(c.id);
      }
      const r = await graph<{ id: string }>(`${IG()}/${user}/media`, { form: { media_type: "CAROUSEL", children: children.join(","), caption: ctx.text, access_token: token } });
      containerId = r.id;
    } else if (images.length === 1) {
      const r = await graph<{ id: string }>(`${IG()}/${user}/media`, { form: { image_url: await images[0].publicUrl(), caption: ctx.text, access_token: token } });
      containerId = r.id;
    } else {
      throw new PublishError("Instagram requires an image or video.");
    }
    await ctx.log("Instagram media container created", { containerId });
    const state = { containerId };
    await ctx.saveState(state);
    // Images are usually ready in seconds – wait briefly before handing over to the status checker.
    for (let i = 0; i < (video ? 0 : 4); i++) {
      await sleep(3000);
      const r = await tryPublish({ ...ctx, state });
      if (r) return r;
    }
    return { kind: "processing", state, checkAfterSec: video ? 30 : 15, message: "Instagram is processing the media" };
  },

  async checkStatus(ctx) {
    const r = await tryPublish(ctx);
    return r ?? { kind: "processing", state: ctx.state, checkAfterSec: 30, message: "Instagram is still processing the media" };
  },

  async metrics({ accessToken, postId }) {
    const media = await graph<{ like_count?: number; comments_count?: number; media_product_type?: string }>(`${IG()}/${postId}`, {
      query: { fields: "like_count,comments_count,media_product_type", access_token: accessToken },
    });
    const out: Record<string, number | null> = { likes: media.like_count ?? null, comments: media.comments_count ?? null, views: null, reach: null, shares: null, saves: null };
    try {
      const ins = await graph<{ data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(`${IG()}/${postId}/insights`, {
        query: { metric: "views,reach,shares,saved", access_token: accessToken },
      });
      for (const d of ins.data) {
        const val = d.values?.[0]?.value ?? d.total_value?.value ?? null;
        if (d.name === "views") out.views = val;
        if (d.name === "reach") out.reach = val;
        if (d.name === "shares") out.shares = val;
        if (d.name === "saved") out.saves = val;
      }
    } catch {
      // insights require instagram_business_manage_insights – leave as unavailable (null)
    }
    return { ...out, raw: media };
  },
};

async function tryPublish(ctx: PublishContext): Promise<PublishResult | null> {
  const containerId = String(ctx.state.containerId ?? "");
  if (!containerId) throw new PublishError("Missing Instagram container id");
  const st = await graph<{ status_code?: string; status?: string }>(`${IG()}/${containerId}`, { query: { fields: "status_code,status", access_token: ctx.accessToken } });
  if (st.status_code === "ERROR" || st.status_code === "EXPIRED") {
    throw new PublishError(`Instagram could not process the media (${st.status_code}): ${st.status ?? "no details"}`, { raw: st });
  }
  if (st.status_code === "PUBLISHED") {
    const existing = ctx.state.mediaId ? String(ctx.state.mediaId) : null;
    if (existing) return done(ctx, existing);
  }
  if (st.status_code !== "FINISHED") return null;
  const pub = await graph<{ id: string }>(`${IG()}/${ctx.account.externalId}/media_publish`, { form: { creation_id: containerId, access_token: ctx.accessToken } });
  return done(ctx, pub.id);
}

async function done(ctx: PublishContext, mediaId: string): Promise<PublishResult> {
  const warnings: string[] = [];
  let url: string | null = null;
  try {
    const p = await graph<{ permalink?: string }>(`${IG()}/${mediaId}`, { query: { fields: "permalink", access_token: ctx.accessToken } });
    url = p.permalink ?? null;
  } catch {
    /* permalink is optional */
  }
  if (ctx.firstComment?.trim()) {
    try {
      await graph(`${IG()}/${mediaId}/comments`, { form: { message: ctx.firstComment, access_token: ctx.accessToken } });
    } catch (err) {
      warnings.push(`Published, but the first comment failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { kind: "published", externalId: mediaId, url, warnings };
}
