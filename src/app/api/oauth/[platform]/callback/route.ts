import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { requireUser } from "@/lib/api";
import { adapterFor, OAUTH_SLUG } from "@/lib/platforms/adapters";
import { saveConnectedAccount } from "@/lib/publishing/tokens";

function back(params: Record<string, string>) {
  const u = new URL("/accounts", env.appUrl);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return NextResponse.redirect(u);
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ platform: string }> }) {
  const { platform: slug } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.redirect(new URL("/login?next=/accounts", env.appUrl));
  }
  const platform = OAUTH_SLUG[slug];
  if (!platform) return back({ error: "Unknown platform" });
  const err = sp.get("error_description") || sp.get("error_message") || sp.get("error");
  if (err) return back({ error: `${slug}: ${err}` });
  const state = sp.get("state") ?? "";
  const code = sp.get("code") ?? "";
  // CSRF protection: state must exist, match the platform and be fresh. It is single-use.
  const saved = await db.oAuthState.findUnique({ where: { state } });
  if (saved) await db.oAuthState.delete({ where: { state } });
  if (!saved || saved.platform !== platform || saved.expiresAt < new Date() || !code) return back({ error: "OAuth state invalid or expired – please try again." });
  try {
    const adapter = adapterFor(platform);
    const accounts = await adapter.exchangeCode!({ code, redirectUri: `${env.appUrl}/api/oauth/${slug}/callback`, codeVerifier: saved.codeVerifier ?? "" });
    for (const acc of accounts) await saveConnectedAccount(user.id, acc);
    return back({ connected: slug, count: String(accounts.length) });
  } catch (e) {
    return back({ error: `${slug}: ${e instanceof Error ? e.message : String(e)}`.slice(0, 400) });
  }
}
