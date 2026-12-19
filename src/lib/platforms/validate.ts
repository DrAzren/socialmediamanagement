import { charCount, composeText, countHashtags } from "./format";
import { PLATFORM_META, type ContentTypeId, type PlatformId } from "./meta";

export type MediaForValidation = {
  type: "IMAGE" | "VIDEO";
  mimeType: string;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  durationSec?: number | null;
  name?: string;
};

export type ValidationInput = {
  platform: PlatformId;
  contentType: ContentTypeId;
  media: MediaForValidation[];
  caption: string;
  hashtags: string[];
  cta?: string | null;
  title?: string | null;
  description?: string | null;
  firstComment?: string | null;
  settings?: Record<string, unknown> | null;
  hasThumbnail?: boolean;
};

export type Issue = { level: "error" | "warning" | "info"; field: string; message: string };

const MB = 1024 * 1024;

export function validatePlatform(input: ValidationInput): Issue[] {
  const meta = PLATFORM_META[input.platform];
  const issues: Issue[] = [];
  const images = input.media.filter((m) => m.type === "IMAGE");
  const videos = input.media.filter((m) => m.type === "VIDEO");
  const text = composeText(input.platform, input);
  const len = charCount(text);

  // ----- text -----
  if (len > meta.captionMax) {
    issues.push({ level: "error", field: "caption", message: `${meta.name} allows ${meta.captionMax.toLocaleString()} characters – this post has ${len.toLocaleString()}.` });
  } else if (len > meta.captionMax * 0.9) {
    issues.push({ level: "warning", field: "caption", message: `Close to the ${meta.captionMax.toLocaleString()} character limit.` });
  }
  const tagCount = countHashtags(input.platform, input);
  if (meta.hashtagMax && tagCount > meta.hashtagMax) {
    issues.push({ level: "error", field: "hashtags", message: `${meta.name} accepts at most ${meta.hashtagMax} hashtag${meta.hashtagMax === 1 ? "" : "s"} (found ${tagCount}).` });
  } else if (meta.hashtagRecommended && tagCount > meta.hashtagRecommended) {
    issues.push({ level: "info", field: "hashtags", message: `${tagCount} hashtags – ${meta.hashtagRecommended} or fewer usually performs better on ${meta.name}.` });
  }
  if (input.platform === "YOUTUBE") {
    const title = (input.title ?? "").trim();
    if (!title) issues.push({ level: "error", field: "title", message: "YouTube requires a title." });
    if (charCount(title) > 100) issues.push({ level: "error", field: "title", message: `YouTube titles are limited to 100 characters (${charCount(title)}).` });
    if (/[<>]/.test(title) || /[<>]/.test(input.description ?? "")) {
      issues.push({ level: "error", field: "title", message: "YouTube rejects '<' and '>' in titles and descriptions." });
    }
  }
  if (input.firstComment?.trim() && !meta.firstComment) {
    issues.push({ level: "info", field: "firstComment", message: meta.firstCommentNote ?? `${meta.name} does not support a first comment via API – it will be skipped.` });
  }

  // ----- media presence -----
  if (input.media.length === 0) {
    if (!meta.supportsText) issues.push({ level: "error", field: "media", message: `${meta.name} requires an image or video.` });
    else if (!text.trim()) issues.push({ level: "error", field: "caption", message: "Write a caption or add media." });
  }
  if (videos.length && !meta.supportsVideo) issues.push({ level: "error", field: "media", message: `${meta.name} does not accept video.` });
  if (images.length && !meta.supportsImage) {
    issues.push({
      level: "error",
      field: "media",
      message: input.platform === "TIKTOK" ? "TikTok photo posts are not enabled in AZREN (they require a verified PULL_FROM_URL domain) – use a video." : `${meta.name} needs a video.`,
    });
  }
  if (videos.length > 1) issues.push({ level: "error", field: "media", message: "Only one video per post is supported." });
  if (videos.length && images.length) issues.push({ level: "error", field: "media", message: "Mixing photos and video in one post is not supported – split them into separate posts." });
  if (images.length > 1) {
    if (!meta.supportsCarousel) issues.push({ level: "error", field: "media", message: `${meta.name} does not support multi-image posts.` });
    else if (meta.carouselMax && images.length > meta.carouselMax) issues.push({ level: "error", field: "media", message: `${meta.name} carousels hold up to ${meta.carouselMax} items (you have ${images.length}).` });
  }

  // ----- per-file checks -----
  for (const m of input.media) {
    const label = m.name ? `"${m.name}"` : "File";
    if (m.type === "IMAGE") {
      if (meta.imageMimes && !meta.imageMimes.includes(m.mimeType)) {
        issues.push({
          level: input.platform === "INSTAGRAM" ? "error" : "warning",
          field: "media",
          message: `${label}: ${meta.name} accepts ${meta.imageMimes.map((x) => x.replace("image/", "").toUpperCase()).join(", ")} images (this is ${m.mimeType.replace("image/", "").toUpperCase()}).${input.platform === "INSTAGRAM" ? " Convert it to JPEG in the Thumbnail Studio." : ""}`,
        });
      }
      if (meta.imageMaxMb && m.sizeBytes > meta.imageMaxMb * MB) {
        issues.push({ level: "error", field: "media", message: `${label} is ${(m.sizeBytes / MB).toFixed(1)} MB – ${meta.name} images must be under ${meta.imageMaxMb} MB.` });
      }
    } else {
      if (meta.videoMimes && !meta.videoMimes.includes(m.mimeType)) {
        issues.push({ level: "warning", field: "media", message: `${label}: ${meta.name} prefers MP4/MOV (H.264).` });
      }
      if (meta.videoMaxMb && m.sizeBytes > meta.videoMaxMb * MB) {
        issues.push({ level: "error", field: "media", message: `${label} is ${(m.sizeBytes / MB).toFixed(0)} MB – limit is ${meta.videoMaxMb.toLocaleString()} MB.` });
      }
      if (m.durationSec != null) {
        if (meta.videoMinSec && m.durationSec < meta.videoMinSec) issues.push({ level: "error", field: "media", message: `Video is ${m.durationSec.toFixed(1)}s – ${meta.name} needs at least ${meta.videoMinSec}s.` });
        if (meta.videoMaxSec && m.durationSec > meta.videoMaxSec) issues.push({ level: "error", field: "media", message: `Video is ${fmtDur(m.durationSec)} – ${meta.name} allows up to ${fmtDur(meta.videoMaxSec)}.` });
        if (input.platform === "YOUTUBE" && input.contentType === "SHORT_VIDEO" && m.durationSec > 180) {
          issues.push({ level: "warning", field: "media", message: "YouTube Shorts must be 3 minutes or shorter – this will be published as a regular video." });
        }
        const creatorMax = Number((input.settings as { maxDurationSec?: number } | null)?.maxDurationSec);
        if (input.platform === "TIKTOK" && creatorMax && m.durationSec > creatorMax) {
          issues.push({ level: "error", field: "media", message: `Your TikTok account allows videos up to ${fmtDur(creatorMax)}.` });
        }
      } else {
        issues.push({ level: "info", field: "media", message: `${label}: duration unknown – it will be checked by ${meta.name} during upload.` });
      }
    }
    // aspect ratio
    if (m.width && m.height) {
      const ratio = m.width / m.height;
      const isVertical = ratio < 0.8;
      if (input.platform === "INSTAGRAM" && m.type === "IMAGE" && (ratio < 0.8 - 0.01 || ratio > 1.91 + 0.01)) {
        issues.push({ level: "error", field: "media", message: `Instagram feed images must be between 4:5 and 1.91:1 (this is ${ratioLabel(m.width, m.height)}). Crop it in the Thumbnail Studio.` });
      }
      if ((input.platform === "TIKTOK" || (input.platform === "INSTAGRAM" && m.type === "VIDEO")) && !isVertical) {
        issues.push({ level: "warning", field: "media", message: `${ratioLabel(m.width, m.height)} video – ${meta.name} performs best with vertical 9:16.` });
      }
      if (input.platform === "YOUTUBE" && input.contentType === "SHORT_VIDEO" && !isVertical && ratio !== 1) {
        issues.push({ level: "warning", field: "media", message: "Shorts should be vertical (9:16) or square." });
      }
      if (input.platform === "YOUTUBE" && input.contentType !== "SHORT_VIDEO" && isVertical) {
        issues.push({ level: "info", field: "media", message: "Vertical video ≤ 3 min will be classified by YouTube as a Short." });
      }
    }
  }

  // ----- platform settings -----
  if (input.platform === "TIKTOK") {
    const s = (input.settings ?? {}) as { privacyLevel?: string; consent?: boolean; mode?: string };
    if ((s.mode ?? "DIRECT") === "DIRECT" && !s.privacyLevel) {
      issues.push({ level: "error", field: "settings", message: "Choose who can view this TikTok (required by TikTok's posting guidelines)." });
    }
  }
  if (input.hasThumbnail && !meta.thumbnail.supported) {
    issues.push({ level: "info", field: "thumbnail", message: meta.thumbnail.note });
  }
  if (meta.publishing === "manual") {
    issues.push({ level: "info", field: "publishing", message: "Published manually – AZREN will create a task with downloadable media and a copy-ready caption." });
  }
  return issues;
}

export function hasErrors(issues: Issue[]) {
  return issues.some((i) => i.level === "error");
}

export function fmtDur(sec: number): string {
  if (sec >= 3600) return `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m`;
  if (sec >= 60) return `${Math.floor(sec / 60)}m${Math.round(sec % 60) ? ` ${Math.round(sec % 60)}s` : ""}`;
  return `${Math.round(sec)}s`;
}

export function ratioLabel(w: number, h: number): string {
  const r = w / h;
  const known: [number, string][] = [[9 / 16, "9:16"], [4 / 5, "4:5"], [1, "1:1"], [16 / 9, "16:9"], [1.91, "1.91:1"], [4 / 3, "4:3"], [3 / 4, "3:4"]];
  for (const [v, l] of known) if (Math.abs(r - v) < 0.02) return l;
  return `${r.toFixed(2)}:1`;
}
