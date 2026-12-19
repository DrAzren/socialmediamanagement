import { json, route } from "@/lib/api";
import { buildAnalytics } from "@/lib/analytics/report";

export const GET = route(async (req, { user }) => {
  const sp = req.nextUrl.searchParams;
  return json(await buildAnalytics(user.id, { from: sp.get("from"), to: sp.get("to"), platform: sp.get("platform") }));
});
