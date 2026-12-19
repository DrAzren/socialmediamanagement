import { db } from "@/lib/db";
import { HttpError, json, route } from "@/lib/api";
import { cancelGeneration, pollGeneration } from "@/lib/higgsfield/service";

/** Refresh status now (also downloads finished outputs). */
export const GET = route<{ id: string }>(async (_req, { user, params }) => {
  const gen = await db.higgsfieldGeneration.findFirst({ where: { id: params.id, userId: user.id } });
  if (!gen) throw new HttpError(404, "Not found");
  const fresh = await pollGeneration(gen.id);
  return json({ ...fresh, estimatedCostUsd: Number(fresh?.estimatedCostUsd ?? 0), chargedUsd: fresh?.chargedUsd === null ? null : Number(fresh?.chargedUsd) });
});

export const DELETE = route<{ id: string }>(async (_req, { user, params }) => {
  await cancelGeneration(user.id, params.id);
  return json({ ok: true });
});

export const maxDuration = 120;
