import { after } from "next/server";
import { json, route } from "@/lib/api";
import { retryPostPlatform, runDueJobs } from "@/lib/publishing/engine";

export const POST = route<{ id: string }>(async (_req, { user, params }) => {
  await retryPostPlatform(user.id, params.id);
  after(() => runDueJobs({ maxJobs: 5, timeBudgetMs: 240_000 }).then(() => undefined));
  return json({ ok: true });
}, { limit: 20 });

export const maxDuration = 300;
