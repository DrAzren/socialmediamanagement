import { storage } from "../storage";
import { LocalStorage } from "../storage/local";
import { Readable } from "node:stream";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm" };

/** Serve a stored object with HTTP Range support (needed for video seeking and platform downloads). */
export async function serveObject(key: string, range: string | null, cache = "private, max-age=3600"): Promise<Response> {
  const s = storage();
  if (!(s instanceof LocalStorage)) {
    return Response.redirect(await s.publicUrl(key, 3600), 302);
  }
  let size: number;
  try {
    size = await s.size(key);
  } catch {
    return new Response("Not found", { status: 404 });
  }
  const ext = key.split(".").pop()?.toLowerCase() ?? "";
  const type = TYPES[ext] ?? "application/octet-stream";
  const headers: Record<string, string> = { "content-type": type, "accept-ranges": "bytes", "cache-control": cache, "x-content-type-options": "nosniff" };
  const m = range?.match(/bytes=(\d*)-(\d*)/);
  if (m) {
    let start = m[1] ? Number(m[1]) : size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    if (!m[1]) end = size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const stream = Readable.toWeb(s.stream(key, start, end)) as ReadableStream;
    return new Response(stream, { status: 206, headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) } });
  }
  const stream = Readable.toWeb(s.stream(key)) as ReadableStream;
  return new Response(stream, { status: 200, headers: { ...headers, "content-length": String(size) } });
}
