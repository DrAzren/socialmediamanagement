import { db } from "../db";
import { HttpError } from "../api";
import { hmac, safeEqual } from "../crypto";
import { storage, newStorageKey, ALLOWED_MIME, MAX_UPLOAD_BYTES } from "../storage";
import { extractFrame, probeImage, probeVideo } from "./probe";
import type { MediaAsset, MediaCategory, MediaSource } from "@/generated/prisma/client";
import { sha256 } from "../crypto";

export function assetUrl(key: string) {
  return `/api/media/file/${key}`;
}

export function serializeAsset(a: MediaAsset) {
  return {
    id: a.id,
    type: a.type,
    category: a.category,
    source: a.source,
    name: a.name,
    originalName: a.originalName,
    mimeType: a.mimeType,
    sizeBytes: a.sizeBytes,
    width: a.width,
    height: a.height,
    durationSec: a.durationSec,
    tags: a.tags,
    url: assetUrl(a.storageKey),
    posterUrl: a.posterKey ? assetUrl(a.posterKey) : a.type === "IMAGE" ? assetUrl(a.storageKey) : null,
    createdAt: a.createdAt.toISOString(),
    meta: a.meta,
  };
}
export type SerializedAsset = ReturnType<typeof serializeAsset>;

export function uploadSignature(key: string, userId: string, exp: number) {
  return hmac(`upload:${userId}:${key}:${exp}`);
}

export function verifyUploadSignature(key: string, userId: string, exp: number, sig: string) {
  return exp > Date.now() / 1000 && safeEqual(uploadSignature(key, userId, exp), sig);
}

export async function createUpload(userId: string, args: { filename: string; mimeType: string; size: number; prefix?: string }) {
  if (!ALLOWED_MIME.has(args.mimeType)) throw new HttpError(415, `Unsupported file type ${args.mimeType}. Use JPEG, PNG, WebP, GIF, MP4, MOV or WebM.`);
  if (args.size <= 0 || args.size > MAX_UPLOAD_BYTES) throw new HttpError(413, "File is empty or larger than 1 GB.");
  const key = newStorageKey(args.prefix ?? "uploads", args.mimeType, args.filename);
  const target = await storage().createUploadTarget(key, args.mimeType);
  if (target.mode === "server") {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const sig = uploadSignature(key, userId, exp);
    return { ...target, uploadUrl: `/api/media/upload?key=${encodeURIComponent(key)}&exp=${exp}&sig=${sig}` };
  }
  return target;
}

/** Register an uploaded object as a MediaAsset after verifying it server-side. */
export async function registerAsset(
  userId: string,
  args: {
    key: string;
    name: string;
    originalName?: string;
    mimeType: string;
    category?: MediaCategory;
    source?: MediaSource;
    tags?: string[];
    clientMeta?: { width?: number; height?: number; durationSec?: number };
    posterDataUrl?: string;
    meta?: Record<string, unknown>;
  },
) {
  if (!/^(uploads|thumbnails|frames|repurpose|higgsfield)\//.test(args.key)) throw new HttpError(400, "Invalid key");
  const existing = await db.mediaAsset.findUnique({ where: { storageKey: args.key } });
  if (existing) return existing;
  const s = storage();
  const size = await s.size(args.key).catch(() => {
    throw new HttpError(400, "Upload not found in storage – it may have failed.");
  });
  // Verify file signature (magic bytes) matches the declared type – never trust the client.
  const head = await s.readRange(args.key, 0, Math.min(size, 64) - 1);
  const sniffed = sniffMime(head);
  if (!sniffed || sniffed.split("/")[0] !== args.mimeType.split("/")[0]) {
    await s.delete(args.key);
    throw new HttpError(415, "File content does not match its type.");
  }
  const type = args.mimeType.startsWith("video/") ? "VIDEO" : "IMAGE";
  let width = args.clientMeta?.width;
  let height = args.clientMeta?.height;
  let durationSec = args.clientMeta?.durationSec;
  let posterKey: string | undefined;
  let checksum: string | undefined;

  if (type === "IMAGE") {
    const buf = await s.get(args.key);
    checksum = sha256(buf);
    const info = await probeImage(buf).catch(() => ({}) as { width?: number; height?: number });
    width = info.width ?? width;
    height = info.height ?? height;
  } else {
    const local = await s.toLocalFile(args.key);
    try {
      const info = await probeVideo(local.path).catch(() => ({}) as Record<string, number | undefined>);
      width = (info.width as number | undefined) ?? width;
      height = (info.height as number | undefined) ?? height;
      durationSec = (info.durationSec as number | undefined) ?? durationSec;
      const frame = await extractFrame(local.path, Math.min(1, (durationSec ?? 2) / 2));
      if (frame) {
        posterKey = newStorageKey("frames", "image/jpeg");
        await s.put(posterKey, frame, "image/jpeg");
      }
    } finally {
      await local.cleanup();
    }
    if (!posterKey && args.posterDataUrl?.startsWith("data:image/jpeg;base64,")) {
      const buf = Buffer.from(args.posterDataUrl.split(",")[1], "base64");
      if (buf.length < 2_000_000) {
        posterKey = newStorageKey("frames", "image/jpeg");
        await s.put(posterKey, buf, "image/jpeg");
      }
    }
  }

  return db.mediaAsset.create({
    data: {
      userId,
      type,
      category: args.category ?? (type === "VIDEO" ? "VIDEOS" : "IMAGES"),
      source: args.source ?? "UPLOAD",
      name: args.name.slice(0, 200),
      originalName: args.originalName,
      mimeType: args.mimeType,
      sizeBytes: size,
      width: width ? Math.round(width) : null,
      height: height ? Math.round(height) : null,
      durationSec: durationSec ?? null,
      storageKey: args.key,
      posterKey,
      checksum,
      tags: (args.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 30),
      meta: (args.meta ?? undefined) as object | undefined,
    },
  });
}

/** Store a server-generated buffer directly as an asset. */
export async function storeBufferAsset(userId: string, buf: Buffer, args: { prefix: string; mimeType: string; name: string; category: MediaCategory; source: MediaSource; tags?: string[]; meta?: Record<string, unknown> }) {
  const key = newStorageKey(args.prefix, args.mimeType);
  await storage().put(key, buf, args.mimeType);
  return registerAsset(userId, { key, name: args.name, mimeType: args.mimeType, category: args.category, source: args.source, tags: args.tags, meta: args.meta });
}

export function sniffMime(b: Buffer): string | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (b.subarray(0, 3).toString("ascii") === "GIF") return "image/gif";
  if (b.subarray(4, 8).toString("ascii") === "ftyp") return b.subarray(8, 12).toString("ascii").startsWith("qt") ? "video/quicktime" : "video/mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  return null;
}
