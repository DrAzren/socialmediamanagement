import { db } from "@/lib/db";
import { getSession } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { json } from "@/lib/api";

export async function GET() {
  const count = await db.user.count();
  const session = await getSession().catch(() => null);
  return json({ hasUser: count > 0, authenticated: Boolean(session), setupTokenRequired: Boolean(env.setupToken), secretsConfigured: Boolean(env.sessionSecret && env.encryptionKey) });
}
