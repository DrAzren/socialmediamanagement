import { db } from "@/lib/db";
import { json, route } from "@/lib/api";
import { higgsfieldBudget } from "@/lib/higgsfield/service";
import { serializeAsset } from "@/lib/media/service";
import { integrationStatus } from "@/lib/env";

export const GET = route(async (_req, { user }) => {
  const items = await db.higgsfieldGeneration.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 60 });
  const assetIds = items.flatMap((i) => i.assetIds);
  const assets = await db.mediaAsset.findMany({ where: { id: { in: assetIds }, userId: user.id } });
  const byId = new Map(assets.map((a) => [a.id, serializeAsset(a)]));
  return json({
    configured: integrationStatus().higgsfield,
    budget: await higgsfieldBudget(user.id),
    items: items.map((i) => ({
      ...i,
      estimatedCostUsd: i.estimatedCostUsd === null ? null : Number(i.estimatedCostUsd),
      chargedUsd: i.chargedUsd === null ? null : Number(i.chargedUsd),
      assets: i.assetIds.map((id) => byId.get(id)).filter(Boolean),
    })),
  });
});
