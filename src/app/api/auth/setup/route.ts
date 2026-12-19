import type { NextRequest } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { assertSameOrigin, errorResponse, HttpError, json, parseBody } from "@/lib/api";
import { createSessionToken, setSessionCookie } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { safeEqual } from "@/lib/crypto";

const schema = z.object({
  name: z.string().min(1).max(80),
  email: z.string().email().max(200),
  password: z.string().min(10, "Use at least 10 characters").max(200),
  setupToken: z.string().optional(),
});

/** First-run: create the single administrator. Disabled once an admin exists. */
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    await rateLimit(`setup:${req.headers.get("x-forwarded-for") ?? "local"}`, 10, 600);
    const body = await parseBody(req, schema);
    if ((await db.user.count()) > 0) throw new HttpError(403, "Setup already completed.");
    if (env.setupToken && !safeEqual(body.setupToken ?? "", env.setupToken)) throw new HttpError(403, "Invalid setup token.");
    if (env.isProd && !env.setupToken) throw new HttpError(403, "Set SETUP_TOKEN in the environment to complete setup in production.");
    const user = await db.user.create({
      data: {
        name: body.name,
        email: body.email.toLowerCase(),
        passwordHash: await bcrypt.hash(body.password, 12),
        settings: { create: { defaultPlatforms: ["INSTAGRAM", "FACEBOOK_PAGE", "TIKTOK"] } },
        writingStyles: {
          create: [
            { name: "Warm educator", tone: "EDUCATIONAL", instructions: "Explain simply, warm and encouraging, short paragraphs, one practical takeaway, gentle CTA.", isDefault: true },
            { name: "Mental health advocate", tone: "EMOTIONAL", instructions: "Compassionate, validating, non-clinical language, normalise seeking help, end with a supportive question." },
          ],
        },
      },
    });
    await setSessionCookie(await createSessionToken({ sub: user.id, email: user.email }));
    return json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
