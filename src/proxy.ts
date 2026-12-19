import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

const PUBLIC_PATHS = [/^\/login$/, /^\/setup$/, /^\/api\/auth\/(login|setup|status)$/, /^\/api\/public\//, /^\/api\/webhooks\//, /^\/api\/cron\//, /^\/api\/oauth\/[a-z]+\/callback$/, /^\/legal\//];

async function valid(token: string | undefined) {
  if (!token || !process.env.SESSION_SECRET) return false;
  try {
    await jwtVerify(token, new TextEncoder().encode(process.env.SESSION_SECRET), { issuer: "azren-social-hub" });
    return true;
  } catch {
    return false;
  }
}

/** Optimistic auth gate. Every API route re-checks the session server-side. */
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC_PATHS.some((r) => r.test(pathname))) return NextResponse.next();
  const ok = await valid(req.cookies.get("azren_session")?.value);
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Uploads are excluded so large bodies are streamed (not buffered by the proxy); the route checks the session itself.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|api/media/upload$|.*\\.(?:png|jpg|svg|webp|ico)$).*)"],
};
