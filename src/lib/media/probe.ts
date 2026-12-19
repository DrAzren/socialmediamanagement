import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";

const run = promisify(execFile);

export type MediaInfo = { width?: number; height?: number; durationSec?: number; codec?: string };

export async function probeImage(buf: Buffer): Promise<MediaInfo> {
  const meta = await sharp(buf).metadata();
  return { width: meta.width, height: meta.height };
}

let ffprobeAvailable: boolean | null = null;
export async function hasFfmpeg(): Promise<boolean> {
  if (ffprobeAvailable !== null) return ffprobeAvailable;
  try {
    await run("ffprobe", ["-version"]);
    await run("ffmpeg", ["-version"]);
    ffprobeAvailable = true;
  } catch {
    ffprobeAvailable = false;
  }
  return ffprobeAvailable;
}

/** Server-side video probing with ffprobe (when installed). Returns {} when unavailable. */
export async function probeVideo(filePath: string): Promise<MediaInfo> {
  if (!(await hasFfmpeg())) return {};
  const { stdout } = await run("ffprobe", [
    "-v", "error",
    "-select_streams", "v:0",
    "-show_entries", "stream=width,height,codec_name:format=duration",
    "-of", "json",
    filePath,
  ]);
  const parsed = JSON.parse(stdout) as { streams?: { width?: number; height?: number; codec_name?: string }[]; format?: { duration?: string } };
  const s = parsed.streams?.[0];
  return {
    width: s?.width,
    height: s?.height,
    codec: s?.codec_name,
    durationSec: parsed.format?.duration ? Number(parsed.format.duration) : undefined,
  };
}

/** Extract a JPEG poster frame at `atSec` with ffmpeg. */
export async function extractFrame(filePath: string, atSec = 1): Promise<Buffer | null> {
  if (!(await hasFfmpeg())) return null;
  const out = path.join(os.tmpdir(), `azren-frame-${crypto.randomUUID()}.jpg`);
  try {
    await run("ffmpeg", ["-y", "-ss", String(atSec), "-i", filePath, "-frames:v", "1", "-q:v", "3", "-vf", "scale='min(1280,iw)':-2", out]);
    return await fs.readFile(out);
  } catch {
    return null;
  } finally {
    await fs.rm(out, { force: true });
  }
}

/**
 * Repurposing helper: trim a clip and optionally reframe to a target aspect ratio
 * (centre crop + scale). Outputs H.264/AAC MP4, the format every platform accepts.
 */
export async function transcodeClip(
  input: string,
  opts: { startSec: number; endSec: number; aspect?: "9:16" | "1:1" | "16:9" | "4:5" | "original" },
): Promise<string> {
  if (!(await hasFfmpeg())) throw new Error("ffmpeg is not installed on this server – cannot create clips.");
  const out = path.join(os.tmpdir(), `azren-clip-${crypto.randomUUID()}.mp4`);
  const filters: string[] = [];
  const dims: Record<string, [number, number]> = { "9:16": [1080, 1920], "1:1": [1080, 1080], "16:9": [1920, 1080], "4:5": [1080, 1350] };
  if (opts.aspect && opts.aspect !== "original") {
    const [w, h] = dims[opts.aspect];
    filters.push(`scale=${w}:${h}:force_original_aspect_ratio=increase`, `crop=${w}:${h}`);
  }
  const args = [
    "-y",
    "-ss", String(opts.startSec),
    "-to", String(opts.endSec),
    "-i", input,
    ...(filters.length ? ["-vf", filters.join(",")] : []),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21",
    "-c:a", "aac", "-b:a", "128k",
    "-movflags", "+faststart",
    out,
  ];
  await run("ffmpeg", args, { maxBuffer: 1024 * 1024 * 20, timeout: 1000 * 60 * 10 });
  return out;
}
