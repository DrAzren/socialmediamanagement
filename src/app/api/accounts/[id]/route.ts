import { db } from "@/lib/db";
import { HttpError, json, route } from "@/lib/api";

/** Disconnect: deletes the stored (encrypted) tokens; keeps the account row for post history. */
export const DELETE = route<{ id: string }>(async (req, { user, params }) => {
  const acc = await db.socialAccount.findFirst({ where: { id: params.id, userId: user.id } });
  if (!acc) throw new HttpError(404, "Account not found");
  const remove = req.nextUrl.searchParams.get("remove") === "1";
  await db.socialToken.deleteMany({ where: { accountId: acc.id } });
  if (remove) await db.socialAccount.delete({ where: { id: acc.id } });
  else await db.socialAccount.update({ where: { id: acc.id }, data: { status: "DISCONNECTED" } });
  return json({ ok: true, note: "Tokens deleted from AZREN. To fully revoke access, also remove the app in the platform's security settings." });
});
