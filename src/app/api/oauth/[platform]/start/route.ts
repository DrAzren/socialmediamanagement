import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { HttpError, route } from "@/lib/api";
import { adapterFor, OAUTH_SLUG } from "@/lib/platforms/adapters";
import { pkceChallenge, randomToken } from "@/lib/crypto";

export const GET = route<{ platform: string }>(async (_req, { params }) => {
  const platform = OAUTH_SLUG[params.platform];
  if (!platform) throw new HttpError(404, "Unknown platform");
  const adapter = adapterFor(platform);
  if (!adapter.isConfigured() || !adapter.authUrl) throw new HttpError(400, `${params.platform} API credentials are not configured – see Settings → Integrations.`);
  const state = randomToken(24);
  const verifier = randomToken(48);
  await db.oAuthState.create({ data: { state, platform, codeVerifier: verifier, expiresAt: new Date(Date.now() + 10 * 60 * 1000) } });
  const url = adapter.authUrl({ state, redirectUri: `${env.appUrl}/api/oauth/${params.platform}/callback`, codeChallenge: pkceChallenge(verifier) });
  return NextResponse.redirect(url);
});
