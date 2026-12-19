import type { NextRequest } from "next/server";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/crypto";
import { runDueJobs } from "@/lib/publishing/engine";

/** Serverless alternative to the worker: call every minute (Vercel Cron, GitHub Actions, cron-job.org). */
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization") ?? "";
  if (!env.cronSecret || !safeEqual(auth, `Bearer ${env.cronSecret}`)) return new Response("Unauthorized", { status: 401 });
  const result = await runDueJobs({ maxJobs: 20, timeBudgetMs: 250_000 });
  return Response.json(result);
}

export const maxDuration = 300;
