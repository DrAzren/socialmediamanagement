import { env, integrationStatus } from "@/lib/env";
import { json, route } from "@/lib/api";
import { hasFfmpeg } from "@/lib/media/probe";

export const GET = route(async () => {
  const slugs = ["facebook", "instagram", "threads", "youtube", "tiktok"];
  return json({
    status: integrationStatus(),
    ffmpeg: await hasFfmpeg(),
    appUrl: env.appUrl,
    aiModel: env.aiModel,
    redirectUris: Object.fromEntries(slugs.map((s) => [s, `${env.appUrl}/api/oauth/${s}/callback`])),
    webhookUrl: `${env.appUrl}/api/webhooks/higgsfield`,
    cronUrl: `${env.appUrl}/api/cron/publish`,
  });
});
