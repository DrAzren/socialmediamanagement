import type { NextRequest } from "next/server";
import { createWriteStream, promises as fs } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { errorResponse, HttpError, json, requireUser, assertSameOrigin } from "@/lib/api";
import { verifyUploadSignature } from "@/lib/media/service";
import { storage, MAX_UPLOAD_BYTES } from "@/lib/storage";
import { LocalStorage } from "@/lib/storage/local";

/** Streamed upload target for the local storage driver (raw body PUT, signed per key). */
export async function PUT(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const key = req.nextUrl.searchParams.get("key") ?? "";
    const exp = Number(req.nextUrl.searchParams.get("exp"));
    const sig = req.nextUrl.searchParams.get("sig") ?? "";
    if (!verifyUploadSignature(key, user.id, exp, sig)) throw new HttpError(403, "Upload link expired or invalid");
    const s = storage();
    if (!(s instanceof LocalStorage)) throw new HttpError(400, "Direct uploads are used with this storage driver");
    if (!req.body) throw new HttpError(400, "Empty body");
    const declared = Number(req.headers.get("content-length") ?? 0);
    if (declared > MAX_UPLOAD_BYTES) throw new HttpError(413, "File too large");
    const full = s.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    let written = 0;
    const limiter = async function* (source: AsyncIterable<Uint8Array>) {
      for await (const chunk of source) {
        written += chunk.length;
        if (written > MAX_UPLOAD_BYTES) throw new HttpError(413, "File too large");
        yield chunk;
      }
    };
    try {
      await pipeline(Readable.fromWeb(req.body as import("node:stream/web").ReadableStream<Uint8Array>), limiter, createWriteStream(full));
    } catch (err) {
      await fs.rm(full, { force: true });
      throw err;
    }
    return json({ ok: true, key, size: written });
  } catch (err) {
    return errorResponse(err);
  }
}
