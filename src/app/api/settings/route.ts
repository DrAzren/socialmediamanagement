import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/lib/db";
import { HttpError, json, parseBody, route } from "@/lib/api";

export const GET = route(async (_req, { user }) => {
  const settings = await db.userSettings.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  const u = await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, email: true } });
  return json({ ...settings, aiMonthlyLimitUsd: Number(settings.aiMonthlyLimitUsd), higgsfieldMonthlyLimitUsd: Number(settings.higgsfieldMonthlyLimitUsd), profile: u });
});

const schema = z.object({
  brandName: z.string().max(100).nullish(),
  brandHandle: z.string().max(100).nullish(),
  brandLogoAssetId: z.string().nullish(),
  defaultPlatforms: z.array(z.enum(["FACEBOOK_PROFILE", "FACEBOOK_PAGE", "INSTAGRAM", "THREADS", "YOUTUBE", "TIKTOK"])).optional(),
  defaultTone: z.string().max(30).optional(),
  defaultLanguage: z.enum(["en", "ms", "mixed"]).optional(),
  reducedMotion: z.boolean().optional(),
  aiMonthlyLimitUsd: z.number().min(0).max(10000).optional(),
  higgsfieldMonthlyLimitUsd: z.number().min(0).max(100000).optional(),
  notifyOnFailure: z.boolean().optional(),
  name: z.string().max(80).optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(10).max(200).optional(),
});

export const PATCH = route(async (req, { user }) => {
  const { name, currentPassword, newPassword, ...settings } = await parseBody(req, schema);
  if (newPassword) {
    const u = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!currentPassword || !(await bcrypt.compare(currentPassword, u.passwordHash))) throw new HttpError(400, "Current password is incorrect.");
    await db.user.update({ where: { id: user.id }, data: { passwordHash: await bcrypt.hash(newPassword, 12) } });
  }
  if (name !== undefined) await db.user.update({ where: { id: user.id }, data: { name } });
  const updated = await db.userSettings.upsert({ where: { userId: user.id }, create: { userId: user.id, ...settings }, update: settings });
  return json({ ...updated, aiMonthlyLimitUsd: Number(updated.aiMonthlyLimitUsd), higgsfieldMonthlyLimitUsd: Number(updated.higgsfieldMonthlyLimitUsd) });
}, { limit: 30 });
