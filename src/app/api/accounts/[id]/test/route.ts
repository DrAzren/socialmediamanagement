import { db } from "@/lib/db";
import { HttpError, json, route } from "@/lib/api";
import { adapterFor } from "@/lib/platforms/adapters";
import { getAccessToken } from "@/lib/publishing/tokens";
import type { PlatformId } from "@/lib/platforms/meta";

export const POST = route<{ id: string }>(async (_req, { user, params }) => {
  const acc = await db.socialAccount.findFirst({ where: { id: params.id, userId: user.id } });
  if (!acc) throw new HttpError(404, "Account not found");
  const adapter = adapterFor(acc.platform as PlatformId);
  if (!adapter.test) return json({ ok: true, details: { note: "Manual account – nothing to test." } });
  try {
    const token = await getAccessToken(acc.id);
    const details = await adapter.test({ accessToken: token, externalId: acc.externalId });
    await db.socialAccount.update({ where: { id: acc.id }, data: { status: "CONNECTED", lastTestedAt: new Date(), lastError: null } });
    return json({ ok: true, details });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const expired = (err as { authExpired?: boolean }).authExpired;
    await db.socialAccount.update({ where: { id: acc.id }, data: { status: expired ? "EXPIRED" : "ERROR", lastTestedAt: new Date(), lastError: message.slice(0, 500) } });
    return json({ ok: false, error: message }, { status: 200 });
  }
}, { limit: 20 });
