import { NextResponse, type NextRequest } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getSession } from "./auth/session";
import { db } from "./db";
import { env } from "./env";
import { rateLimit } from "./rate-limit";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export function json<T>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function errorResponse(err: unknown) {
  if (err instanceof HttpError) {
    return NextResponse.json({ error: err.message, details: err.details }, { status: err.status });
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "Validation failed", details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })) },
      { status: 400 },
    );
  }
  console.error("[api] unhandled error", err);
  return NextResponse.json({ error: err instanceof Error ? err.message : "Internal server error" }, { status: 500 });
}

/**
 * CSRF protection for cookie-authenticated mutations: the session cookie is SameSite=Lax and
 * every state-changing request must come from our own origin.
 */
export function assertSameOrigin(req: NextRequest) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin) {
    // Browsers always send Origin on cross-origin POST; a missing header means same-origin or non-browser.
    const fetchSite = req.headers.get("sec-fetch-site");
    if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") throw new HttpError(403, "Cross-site request blocked");
    return;
  }
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw new HttpError(403, "Invalid origin");
  }
  const allowed = new Set([host, new URL(env.appUrl).host].filter(Boolean));
  if (!allowed.has(originHost)) throw new HttpError(403, "Cross-site request blocked");
}

export type AuthedUser = { id: string; email: string };

export async function requireUser(): Promise<AuthedUser> {
  const session = await getSession();
  if (!session) throw new HttpError(401, "Not authenticated");
  const user = await db.user.findUnique({ where: { id: session.sub }, select: { id: true, email: true } });
  if (!user) throw new HttpError(401, "Session user no longer exists");
  return user;
}

type Ctx<P> = { params: Promise<P> };

/** Wrap a route handler with auth, CSRF origin check, rate limiting and uniform error handling. */
export function route<P = Record<string, string>>(
  handler: (req: NextRequest, ctx: { user: AuthedUser; params: P }) => Promise<Response>,
  opts: { limit?: number; windowSec?: number } = {},
) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      assertSameOrigin(req);
      const user = await requireUser();
      if (req.method !== "GET") {
        await rateLimit(`api:${user.id}:${req.nextUrl.pathname}`, opts.limit ?? 120, opts.windowSec ?? 60);
      }
      const params = (await ctx.params) as P;
      return await handler(req, { user, params });
    } catch (err) {
      return errorResponse(err);
    }
  };
}

export async function parseBody<T>(req: NextRequest, schema: ZodType<T>): Promise<T> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new HttpError(400, "Request body must be JSON");
  }
  return schema.parse(raw);
}
