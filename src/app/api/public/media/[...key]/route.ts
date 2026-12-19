import type { NextRequest } from "next/server";
import { verifyPublicSignature } from "@/lib/storage/local";
import { serveObject } from "@/lib/media/serve";

/**
 * Time-limited signed URLs so Meta / Higgsfield can download media for publishing.
 * No session needed, but the HMAC signature and expiry are mandatory.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ key: string[] }> }) {
  const key = (await ctx.params).key.join("/");
  const ok = verifyPublicSignature(key, req.nextUrl.searchParams.get("exp"), req.nextUrl.searchParams.get("sig"));
  if (!ok) return new Response("Link expired or invalid", { status: 403 });
  return serveObject(key, req.headers.get("range"), "public, max-age=600");
}

export const HEAD = GET;
