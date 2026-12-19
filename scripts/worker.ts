/**
 * AZREN background worker – processes scheduled publishing, status checks, Higgsfield polling,
 * token refresh and analytics sync. Run with: npm run worker
 * Safe to run several instances: jobs are claimed with FOR UPDATE SKIP LOCKED.
 */
import "dotenv/config";
import { runDueJobs } from "../src/lib/publishing/engine";
import { refreshExpiringTokens } from "../src/lib/publishing/tokens";
import { syncRecentAnalytics } from "../src/lib/analytics/sync";
import { db } from "../src/lib/db";

const TICK_MS = Number(process.env.WORKER_TICK_MS ?? 10_000);
let stopping = false;
let lastHourly = 0;

async function tick() {
  const { processed } = await runDueJobs({ maxJobs: 25, timeBudgetMs: 55_000 });
  if (processed) console.log(`[worker] processed ${processed} job(s)`);
  if (Date.now() - lastHourly > 60 * 60 * 1000) {
    lastHourly = Date.now();
    const t = await refreshExpiringTokens();
    const a = await syncRecentAnalytics();
    console.log(`[worker] hourly: tokens refreshed=${t.refreshed} failed=${t.failed}, analytics synced=${a.synced}`);
  }
}

async function main() {
  console.log("[worker] AZREN worker started");
  while (!stopping) {
    try {
      await tick();
    } catch (err) {
      console.error("[worker] tick failed", err);
    }
    await new Promise((r) => setTimeout(r, TICK_MS));
  }
  await db.$disconnect();
}

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    console.log(`[worker] ${sig} received – finishing current tick`);
    stopping = true;
  });
}

main();
