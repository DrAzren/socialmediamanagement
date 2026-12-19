import { env } from "../../env";
import { PLATFORM_META } from "../meta";
import { sleep, withQuery } from "./http";
import { graph } from "./meta-graph";
import { PublishError, type PlatformAdapter, type PublishContext, type PublishResult } from "./types";

const T = "https://graph.threads.net/v1.0";

export const threadsAdapter: PlatformAdapter = {
  platform: "THREADS",
  isConfigured: () => Boolean(env.threads.appId && env.threads.appSecret),

  authUrl({ state, redirectUri }) {
    return withQuery("https://threads.net/oauth/authorize", {
      client_id: env.threads.appId,
      redirect_uri: redirectUri,
      scope: PLATFORM_META.THREADS.scopes.join(","),
      response_type: "code",
      state,
    });
  },

  async exchangeCode({ code, redirectUri }) {
    const short = await graph<{ access_token: string; user_id: string }>("https://graph.threads.net/oauth/access_token", {
      form: { client_id: env.threads.appId, client_secret: env.threads.appSecret, grant_type: "authorization_code", redirect_uri: redirectUri, code },
    });
    const long = await graph<{ access_token: string; expires_in: number }>("https://graph.threads.net/access_token", {
      query: { grant_type: "th_exchange_token", client_secret: env.threads.appSecret, access_token: short.access_token },
    });
    const me = await graph<{ id: string; username: string; name?: string; threads_profile_picture_url?: string }>(`${T}/me`, {
      query: { fields: "id,username,name,threads_profile_picture_url", access_token: long.access_token },
    });
    return [
      {
        platform: "THREADS",
        externalId: me.id,
        name: me.name || me.username,
        username: me.username,
        avatarUrl: me.threads_profile_picture_url ?? null,
        accountType: "PROFILE",
        token: { accessToken: long.access_token, expiresAt: new Date(Date.now() + long.expires_in * 1000), scopes: PLATFORM_META.THREADS.scopes },
      },
    ];
  },

  async refresh(token) {
    const r = await graph<{ access_token: string; expires_in: number }>("https://graph.threads.net/refresh_access_token", {
      query: { grant_type: "th_refresh_token", access_token: token.accessToken },
    });
    return { accessToken: r.access_token, expiresAt: new Date(Date.now() + r.expires_in * 1000) };
  },

  async test({ accessToken }) {
    return graph(`${T}/me`, { query: { fields: "id,username", access_token: accessToken } });
  },

  async publish(ctx) {
    const user = ctx.account.externalId;
    const token = ctx.accessToken;
    const images = ctx.media.filter((m) => m.type === "IMAGE");
    const video = ctx.media.find((m) => m.type === "VIDEO");
    let containerId: string;
    if (images.length + (video ? 1 : 0) > 1) {
      const children: string[] = [];
      for (const m of ctx.media) {
        const c = await graph<{ id: string }>(`${T}/${user}/threads`, {
          form: { media_type: m.type, is_carousel_item: true, [m.type === "IMAGE" ? "image_url" : "video_url"]: await m.publicUrl(), access_token: token },
        });
        children.push(c.id);
      }
      await sleep(5000);
      containerId = (await graph<{ id: string }>(`${T}/${user}/threads`, { form: { media_type: "CAROUSEL", children: children.join(","), text: ctx.text, access_token: token } })).id;
    } else if (video) {
      containerId = (await graph<{ id: string }>(`${T}/${user}/threads`, { form: { media_type: "VIDEO", video_url: await video.publicUrl(), text: ctx.text, access_token: token } })).id;
    } else if (images.length === 1) {
      containerId = (await graph<{ id: string }>(`${T}/${user}/threads`, { form: { media_type: "IMAGE", image_url: await images[0].publicUrl(), text: ctx.text, access_token: token } })).id;
    } else {
      containerId = (await graph<{ id: string }>(`${T}/${user}/threads`, { form: { media_type: "TEXT", text: ctx.text, access_token: token } })).id;
    }
    await ctx.log("Threads container created", { containerId });
    const state = { containerId };
    await ctx.saveState(state);
    if (!video) {
      // Meta recommends waiting before publishing; text/image containers are typically ready quickly.
      for (let i = 0; i < 4; i++) {
        await sleep(3000);
        const r = await tryPublish({ ...ctx, state });
        if (r) return r;
      }
    }
    return { kind: "processing", state, checkAfterSec: 30, message: "Threads is processing the media" };
  },

  async checkStatus(ctx) {
    return (await tryPublish(ctx)) ?? { kind: "processing", state: ctx.state, checkAfterSec: 30, message: "Threads is still processing" };
  },

  async metrics({ accessToken, postId }) {
    const out: Record<string, number | null> = { views: null, likes: null, comments: null, shares: null };
    const ins = await graph<{ data: { name: string; values?: { value: number }[] }[] }>(`${T}/${postId}/insights`, {
      query: { metric: "views,likes,replies,reposts,quotes,shares", access_token: accessToken },
    });
    let reposts = 0;
    for (const d of ins.data) {
      const val = d.values?.[0]?.value ?? null;
      if (d.name === "views") out.views = val;
      if (d.name === "likes") out.likes = val;
      if (d.name === "replies") out.comments = val;
      if (d.name === "reposts" || d.name === "quotes" || d.name === "shares") reposts += val ?? 0;
    }
    out.shares = reposts;
    return { ...out, raw: ins };
  },
};

async function tryPublish(ctx: PublishContext): Promise<PublishResult | null> {
  const containerId = String(ctx.state.containerId ?? "");
  if (!containerId) throw new PublishError("Missing Threads container id");
  const st = await graph<{ status?: string; error_message?: string }>(`${T}/${containerId}`, { query: { fields: "status,error_message", access_token: ctx.accessToken } });
  if (st.status === "ERROR" || st.status === "EXPIRED") throw new PublishError(`Threads rejected the media: ${st.error_message ?? st.status}`, { raw: st });
  if (st.status !== "FINISHED") return null;
  const pub = await graph<{ id: string }>(`${T}/${ctx.account.externalId}/threads_publish`, { form: { creation_id: containerId, access_token: ctx.accessToken } });
  const warnings: string[] = [];
  let url: string | null = null;
  try {
    url = (await graph<{ permalink?: string }>(`${T}/${pub.id}`, { query: { fields: "permalink", access_token: ctx.accessToken } })).permalink ?? null;
  } catch {
    /* optional */
  }
  if (ctx.firstComment?.trim()) {
    try {
      const reply = await graph<{ id: string }>(`${T}/${ctx.account.externalId}/threads`, {
        form: { media_type: "TEXT", text: ctx.firstComment, reply_to_id: pub.id, access_token: ctx.accessToken },
      });
      await sleep(3000);
      await graph(`${T}/${ctx.account.externalId}/threads_publish`, { form: { creation_id: reply.id, access_token: ctx.accessToken } });
    } catch (err) {
      warnings.push(`Published, but the reply (first comment) failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return { kind: "published", externalId: pub.id, url, warnings };
}
