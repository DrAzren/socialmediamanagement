import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { assertSameOrigin, errorResponse, HttpError, json, parseBody } from "@/lib/api";
import { createSessionToken, setSessionCookie } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";

const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 12);
const schema = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });

export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    await rateLimit(`login:${ip}`, 10, 900);
    const body = await parseBody(req, schema);
    const user = await db.user.findUnique({ where: { email: body.email.toLowerCase() } });
    // Constant-ish time: always run bcrypt
    const ok = await bcrypt.compare(body.password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok) throw new HttpError(401, "Incorrect email or password.");
    await setSessionCookie(await createSessionToken({ sub: user.id, email: user.email }));
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
