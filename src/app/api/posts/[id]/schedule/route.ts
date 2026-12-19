import { z } from "zod";
import { after } from "next/server";
import { json, parseBody, route } from "@/lib/api";
import { runDueJobs, schedulePost } from "@/lib/publishing/engine";

const schema = z.object({ scheduledAt: z.string().datetime({ offset: true }) });

/** Schedule or reschedule (also used by calendar drag-and-drop). */
export const POST = route<{ id: string }>(async (req, { user, params }) => {
  const { scheduledAt } = await parseBody(req, schema);
  const when = new Date(scheduledAt);
  const res = await schedulePost(user.id, params.id, when);
  if (when.getTime() - Date.now() < 60_000) after(() => runDueJobs({ maxJobs: 10 }).then(() => undefined));
  return json({ ok: true, runAt: res.runAt.toISOString(), issues: res.issues });
});
