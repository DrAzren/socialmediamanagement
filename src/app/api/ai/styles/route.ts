import { z } from "zod";
import { db } from "@/lib/db";
import { json, parseBody, route } from "@/lib/api";

export const GET = route(async (_req, { user }) => {
  return json({ items: await db.writingStyle.findMany({ where: { userId: user.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] }) });
});

const schema = z.object({
  name: z.string().min(1).max(60),
  tone: z.string().max(30),
  instructions: z.string().min(1).max(2000),
  sample: z.string().max(3000).nullish(),
  isDefault: z.boolean().default(false),
});

export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, schema);
  if (body.isDefault) await db.writingStyle.updateMany({ where: { userId: user.id }, data: { isDefault: false } });
  return json(await db.writingStyle.create({ data: { ...body, sample: body.sample ?? null, userId: user.id } }), { status: 201 });
});
