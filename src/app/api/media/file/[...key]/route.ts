import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { errorResponse, HttpError, requireUser } from "@/lib/api";
import { serveObject } from "@/lib/media/serve";

/** Authenticated media access for the dashboard. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ key: string[] }> }) {
  try {
    const user = await requireUser();
    const key = (await ctx.params).key.join("/");
    const owned = await db.mediaAsset.findFirst({ where: { userId: user.id, OR: [{ storageKey: key }, { posterKey: key }] }, select: { id: true } });
    if (!owned) throw new HttpError(404, "Not found");
    const res = await serveObject(key, req.headers.get("range"));
    if (req.nextUrl.searchParams.get("download") === "1" && res.ok) {
      res.headers.set("content-disposition", `attachment; filename="${key.split("/").pop()}"`);
    }
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
