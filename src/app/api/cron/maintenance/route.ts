import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { db } from "@/lib/db";
import { safeEqual } from "@/lib/crypto";
import { refreshExpiringTokens } from "@/lib/publishing/tokens";
import { syncRecentAnalytics } from "@/lib/analytics/sync";

/** Hourly: refresh tokens, sync analytics, clean expired OAuth states and rate-limit buckets. */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (!env.cronSecret || !safeEqual(auth, `Bearer ${env.cronSecret}`)) return new Response("Unauthorized", { status: 401 });
  const tokens = await refreshExpiringTokens();
  const analytics = await syncRecentAnalytics(40);
  await db.oAuthState.deleteMany({ where: { expiresAt: { lt: new Date() } } });
  await db.rateLimitBucket.deleteMany({ where: { windowStart: { lt: new Date(Date.now() - 86400000) } } });
  return Response.json({ tokens, analytics });
}

export const maxDuration = 300;
