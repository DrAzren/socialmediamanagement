import { db } from "@/lib/db";
import { HttpError, json, route } from "@/lib/api";
import { tiktokCreatorInfo } from "@/lib/platforms/adapters/tiktok";
import { getAccessToken } from "@/lib/publishing/tokens";

/** TikTok requires showing the creator's current privacy options & limits in the composer. */
export const GET = route<{ id: string }>(async (_req, { user, params }) => {
  const acc = await db.socialAccount.findFirst({ where: { id: params.id, userId: user.id, platform: "TIKTOK" } });
  if (!acc) throw new HttpError(404, "TikTok account not found");
  const info = await tiktokCreatorInfo(await getAccessToken(acc.id));
  return json(info);
});
