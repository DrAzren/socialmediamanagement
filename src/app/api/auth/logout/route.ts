import type { NextRequest } from "next/server";
import { assertSameOrigin, errorResponse, json } from "@/lib/api";
import { clearSessionCookie } from "@/lib/auth/session";

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    await clearSessionCookie();
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
