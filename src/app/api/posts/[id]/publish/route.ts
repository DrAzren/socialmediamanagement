import { after } from "next/server";
import { json, route } from "@/lib/api";
import { runDueJobs, schedulePost } from "@/lib/publishing/engine";

/** Publish now: queue every enabled platform and start processing right after the response. */
export const POST = route<{ id: string }>(async (_req, { user, params }) => {
  const res = await schedulePost(user.id, params.id, null);
  after(() => runDueJobs({ maxJobs: 10, timeBudgetMs: 240_000 }).then(() => undefined));
  return json({ ok: true, issues: res.issues });
}, { limit: 20 });

export const maxDuration = 300;
