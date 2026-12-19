import { z } from "zod";
import { db } from "@/lib/db";
import { json, parseBody, route } from "@/lib/api";

const schema = z.object({ name: z.string().min(1).max(100), profileUrl: z.string().url().max(500).optional() });

/** Facebook personal profiles cannot be connected via API – register one for manual publishing tasks. */
export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, schema);
  const acc = await db.socialAccount.create({
    data: {
      userId: user.id,
      platform: "FACEBOOK_PROFILE",
      externalId: `manual-${crypto.randomUUID()}`,
      name: body.name,
      accountType: "MANUAL",
      status: "CONNECTED",
      metadata: { profileUrl: body.profileUrl ?? null, manual: true },
    },
  });
  return json(acc, { status: 201 });
});
