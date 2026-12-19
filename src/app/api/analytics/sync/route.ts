import { json, route } from "@/lib/api";
import { syncRecentAnalytics } from "@/lib/analytics/sync";

export const POST = route(async () => json(await syncRecentAnalytics(30)), { limit: 5, windowSec: 300 });
export const maxDuration = 120;
