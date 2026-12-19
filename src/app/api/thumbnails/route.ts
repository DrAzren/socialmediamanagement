import { z } from "zod";
import { db } from "@/lib/db";
import { HttpError, json, parseBody, route } from "@/lib/api";
import { serializeAsset } from "@/lib/media/service";

export const GET = route(async (req, { user }) => {
  const postId = req.nextUrl.searchParams.get("postId");
  const items = await db.thumbnail.findMany({ where: { userId: user.id, ...(postId ? { postId } : {}) }, include: { asset: true }, orderBy: { createdAt: "desc" }, take: 100 });
  return json({ items: items.map((t) => ({ id: t.id, template: t.template, width: t.width, height: t.height, design: t.design, postId: t.postId, sourceAssetId: t.sourceAssetId, createdAt: t.createdAt.toISOString(), asset: serializeAsset(t.asset) })) });
});

const schema = z.object({
  assetId: z.string(),
  sourceAssetId: z.string().nullish(),
  postId: z.string().nullish(),
  template: z.string().max(40),
  width: z.number().int().min(16).max(8000),
  height: z.number().int().min(16).max(8000),
  design: z.record(z.string(), z.unknown()).nullish(),
});

export const POST = route(async (req, { user }) => {
  const body = await parseBody(req, schema);
  const asset = await db.mediaAsset.findFirst({ where: { id: body.assetId, userId: user.id, type: "IMAGE" } });
  if (!asset) throw new HttpError(404, "Rendered thumbnail image not found");
  if (body.postId && !(await db.post.findFirst({ where: { id: body.postId, userId: user.id } }))) throw new HttpError(404, "Post not found");
  await db.mediaAsset.update({ where: { id: asset.id }, data: { category: "THUMBNAILS" } });
  const t = await db.thumbnail.create({
    data: { userId: user.id, assetId: asset.id, sourceAssetId: body.sourceAssetId ?? null, postId: body.postId ?? null, template: body.template, width: body.width, height: body.height, design: (body.design ?? undefined) as object | undefined },
    include: { asset: true },
  });
  return json({ id: t.id, template: t.template, width: t.width, height: t.height, asset: serializeAsset(t.asset) }, { status: 201 });
});
