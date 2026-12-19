"use client";

import { api } from "./api";
import type { SerializedAsset } from "@/lib/media/service";

type Target = { mode: "server" | "direct"; key: string; uploadUrl: string; headers?: Record<string, string> };

/** Read dimensions/duration and a poster frame in the browser (server re-verifies with ffprobe when available). */
export async function readMediaMeta(file: File): Promise<{ width?: number; height?: number; durationSec?: number; posterDataUrl?: string }> {
  const url = URL.createObjectURL(file);
  try {
    if (file.type.startsWith("image/")) {
      const img = new Image();
      img.src = url;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    }
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    await new Promise<void>((res, rej) => {
      video.onloadedmetadata = () => res();
      video.onerror = () => rej(new Error("Cannot read video"));
    });
    const meta = { width: video.videoWidth, height: video.videoHeight, durationSec: video.duration };
    try {
      video.currentTime = Math.min(1, video.duration / 2);
      await new Promise<void>((res) => (video.onseeked = () => res()));
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      canvas.width = Math.round(video.videoWidth * scale);
      canvas.height = Math.round(video.videoHeight * scale);
      canvas.getContext("2d")!.drawImage(video, 0, 0, canvas.width, canvas.height);
      return { ...meta, posterDataUrl: canvas.toDataURL("image/jpeg", 0.8) };
    } catch {
      return meta;
    }
  } catch {
    return {};
  } finally {
    URL.revokeObjectURL(url);
  }
}

function put(url: string, body: Blob, contentType: string, headers: Record<string, string>, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    for (const [k, v] of Object.entries(headers)) if (k.toLowerCase() !== "content-type") xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status}) ${xhr.responseText.slice(0, 200)}`)));
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(body);
  });
}

export async function uploadFile(
  file: File | Blob,
  opts: { name?: string; category?: string; source?: "UPLOAD" | "THUMBNAIL_STUDIO" | "FRAME_EXTRACT"; tags?: string[]; prefix?: "uploads" | "thumbnails" | "frames"; meta?: Record<string, unknown>; onProgress?: (p: number) => void } = {},
): Promise<SerializedAsset> {
  const name = opts.name ?? (file instanceof File ? file.name.replace(/\.[^.]+$/, "") : "Untitled");
  const filename = file instanceof File ? file.name : `${name}.${file.type.split("/")[1] ?? "bin"}`;
  const target = await api<Target>("/api/media/upload-url", { body: { filename, mimeType: file.type, size: file.size, prefix: opts.prefix ?? "uploads" } });
  const clientMeta = file instanceof File ? await readMediaMeta(file) : {};
  await put(target.uploadUrl, file, file.type, target.headers ?? {}, (p) => opts.onProgress?.(p * 0.95));
  const asset = await api<SerializedAsset>("/api/media/complete", {
    body: {
      key: target.key,
      name,
      originalName: file instanceof File ? file.name : undefined,
      mimeType: file.type,
      category: opts.category,
      source: opts.source,
      tags: opts.tags,
      meta: opts.meta,
      clientMeta: { width: clientMeta.width, height: clientMeta.height, durationSec: clientMeta.durationSec },
      posterDataUrl: clientMeta.posterDataUrl,
    },
  });
  opts.onProgress?.(1);
  return asset;
}
