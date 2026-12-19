/**
 * Client-safe platform catalogue: names, colours, limits and the real API capabilities
 * of each platform. Shared by the composer (validation, counters, previews) and the server.
 */

export const PLATFORMS = ["FACEBOOK_PROFILE", "FACEBOOK_PAGE", "INSTAGRAM", "THREADS", "YOUTUBE", "TIKTOK"] as const;
export type PlatformId = (typeof PLATFORMS)[number];

export type ContentTypeId = "TEXT" | "IMAGE" | "CAROUSEL" | "VIDEO" | "SHORT_VIDEO";

export type PlatformMeta = {
  id: PlatformId;
  name: string;
  short: string;
  color: string;
  gradient: string;
  /** "api" = real publishing through the official API, "manual" = guided manual workflow */
  publishing: "api" | "manual";
  integration: "facebook" | "instagram" | "threads" | "youtube" | "tiktok" | null;
  captionMax: number;
  titleMax?: number;
  descriptionMax?: number;
  hashtagMax?: number;
  hashtagRecommended?: number;
  supportsText: boolean;
  supportsImage: boolean;
  supportsCarousel: boolean;
  carouselMax?: number;
  carouselMin?: number;
  supportsVideo: boolean;
  videoMinSec?: number;
  videoMaxSec?: number;
  videoMaxMb?: number;
  imageMaxMb?: number;
  imageMimes?: string[];
  videoMimes?: string[];
  aspect?: { min: number; max: number; recommended: string };
  firstComment: boolean;
  firstCommentNote?: string;
  thumbnail: { supported: boolean; mode: "custom-upload" | "cover-image" | "frame-timestamp" | "none"; note: string };
  requirements: string[];
  scopes: string[];
};

const MP4_MOV = ["video/mp4", "video/quicktime"];

export const PLATFORM_META: Record<PlatformId, PlatformMeta> = {
  FACEBOOK_PROFILE: {
    id: "FACEBOOK_PROFILE",
    name: "Facebook Profile",
    short: "FB Profile",
    color: "#1877F2",
    gradient: "from-[#1877F2] to-[#0b4fb3]",
    publishing: "manual",
    integration: null,
    captionMax: 63206,
    hashtagRecommended: 3,
    supportsText: true,
    supportsImage: true,
    supportsCarousel: true,
    carouselMax: 80,
    supportsVideo: true,
    videoMaxSec: 240 * 60,
    firstComment: false,
    firstCommentNote: "Add the first comment yourself after posting.",
    thumbnail: { supported: false, mode: "none", note: "Choose the thumbnail in the Facebook app while posting manually." },
    requirements: [
      "Meta removed the publish_actions permission in 2018 – no app can post to a personal profile.",
      "AZREN prepares a manual publishing task: download media, copy caption, get a reminder.",
    ],
    scopes: [],
  },
  FACEBOOK_PAGE: {
    id: "FACEBOOK_PAGE",
    name: "Facebook Page",
    short: "FB Page",
    color: "#1877F2",
    gradient: "from-[#1877F2] to-[#3b5bdb]",
    publishing: "api",
    integration: "facebook",
    captionMax: 63206,
    hashtagRecommended: 3,
    supportsText: true,
    supportsImage: true,
    supportsCarousel: true,
    carouselMax: 10,
    carouselMin: 2,
    supportsVideo: true,
    videoMaxSec: 240 * 60,
    videoMaxMb: 10240,
    imageMaxMb: 10,
    imageMimes: ["image/jpeg", "image/png", "image/gif", "image/webp"],
    videoMimes: MP4_MOV,
    firstComment: true,
    thumbnail: {
      supported: false,
      mode: "none",
      note: "Videos published by URL use Facebook's auto-generated thumbnail. Change it in Meta Business Suite if needed.",
    },
    requirements: [
      "Meta app with Facebook Login for Business.",
      "Permissions: pages_show_list, pages_read_engagement, pages_manage_posts (Advanced Access requires Meta App Review + Business Verification).",
      "You must have a task/role on the Page.",
    ],
    scopes: ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "read_insights", "business_management"],
  },
  INSTAGRAM: {
    id: "INSTAGRAM",
    name: "Instagram",
    short: "Instagram",
    color: "#E1306C",
    gradient: "from-[#F58529] via-[#DD2A7B] to-[#8134AF]",
    publishing: "api",
    integration: "instagram",
    captionMax: 2200,
    hashtagMax: 30,
    hashtagRecommended: 5,
    supportsText: false,
    supportsImage: true,
    supportsCarousel: true,
    carouselMax: 10,
    carouselMin: 2,
    supportsVideo: true,
    videoMinSec: 3,
    videoMaxSec: 15 * 60,
    videoMaxMb: 300,
    imageMaxMb: 8,
    imageMimes: ["image/jpeg"],
    videoMimes: MP4_MOV,
    aspect: { min: 0.8, max: 1.91, recommended: "4:5 feed · 9:16 Reels" },
    firstComment: true,
    thumbnail: {
      supported: true,
      mode: "cover-image",
      note: "Reels accept a custom cover image (cover_url). Feed images have no separate thumbnail.",
    },
    requirements: [
      "Instagram professional account (Business or Creator). Personal accounts cannot publish via API.",
      "Instagram API with Instagram Login – scopes instagram_business_basic + instagram_business_content_publish (App Review for Advanced Access).",
      "Media must be reachable at a public HTTPS URL (Instagram downloads it).",
      "Limit: 100 API-published posts per 24 hours.",
    ],
    scopes: ["instagram_business_basic", "instagram_business_content_publish", "instagram_business_manage_comments", "instagram_business_manage_insights"],
  },
  THREADS: {
    id: "THREADS",
    name: "Threads",
    short: "Threads",
    color: "#a3a3a3",
    gradient: "from-[#2b2b2b] to-[#000000]",
    publishing: "api",
    integration: "threads",
    captionMax: 500,
    hashtagMax: 1,
    hashtagRecommended: 1,
    supportsText: true,
    supportsImage: true,
    supportsCarousel: true,
    carouselMax: 20,
    carouselMin: 2,
    supportsVideo: true,
    videoMaxSec: 5 * 60,
    videoMaxMb: 1024,
    imageMaxMb: 8,
    imageMimes: ["image/jpeg", "image/png"],
    videoMimes: MP4_MOV,
    firstComment: true,
    firstCommentNote: "Posted as a reply to your own thread.",
    thumbnail: { supported: false, mode: "none", note: "Threads does not accept custom video thumbnails via API." },
    requirements: [
      "Threads API app – scopes threads_basic + threads_content_publish (+ threads_manage_replies for first comment, threads_manage_insights for metrics).",
      "Only one topic tag (hashtag) is used per post.",
      "Limit: 250 API-published posts per 24 hours.",
    ],
    scopes: ["threads_basic", "threads_content_publish", "threads_manage_replies", "threads_manage_insights"],
  },
  YOUTUBE: {
    id: "YOUTUBE",
    name: "YouTube",
    short: "YouTube",
    color: "#FF0000",
    gradient: "from-[#FF0000] to-[#b30000]",
    publishing: "api",
    integration: "youtube",
    captionMax: 5000,
    titleMax: 100,
    descriptionMax: 5000,
    hashtagMax: 15,
    hashtagRecommended: 3,
    supportsText: false,
    supportsImage: false,
    supportsCarousel: false,
    supportsVideo: true,
    videoMaxSec: 12 * 60 * 60,
    videoMaxMb: 256 * 1024,
    videoMimes: [...MP4_MOV, "video/webm"],
    firstComment: false,
    firstCommentNote: "Pinning a comment is not available in the YouTube Data API.",
    thumbnail: {
      supported: true,
      mode: "custom-upload",
      note: "Custom thumbnails are uploaded with thumbnails.set (channel must be verified for custom thumbnails; max 2 MB).",
    },
    requirements: [
      "Google Cloud project with YouTube Data API v3 and OAuth consent screen.",
      "Scope: youtube.upload (+ youtube.readonly for channel info and statistics).",
      "Unverified API projects can only upload as PRIVATE until Google's compliance audit is passed.",
      "Default quota: 10,000 units/day – one upload costs ~1,600 units.",
    ],
    scopes: ["https://www.googleapis.com/auth/youtube.upload", "https://www.googleapis.com/auth/youtube.readonly"],
  },
  TIKTOK: {
    id: "TIKTOK",
    name: "TikTok",
    short: "TikTok",
    color: "#25F4EE",
    gradient: "from-[#25F4EE] via-[#111111] to-[#FE2C55]",
    publishing: "api",
    integration: "tiktok",
    captionMax: 2200,
    hashtagRecommended: 5,
    supportsText: false,
    supportsImage: false,
    supportsCarousel: false,
    supportsVideo: true,
    videoMinSec: 3,
    videoMaxSec: 10 * 60,
    videoMaxMb: 4096,
    videoMimes: ["video/mp4", "video/quicktime", "video/webm"],
    aspect: { min: 0.5, max: 1.91, recommended: "9:16" },
    firstComment: false,
    firstCommentNote: "The Content Posting API cannot post comments.",
    thumbnail: { supported: true, mode: "frame-timestamp", note: "TikTok uses a frame of the video as cover (video_cover_timestamp_ms)." },
    requirements: [
      "TikTok for Developers app with Content Posting API; scopes video.publish (Direct Post) and video.upload (Upload as Draft).",
      "Until the app passes TikTok's audit, Direct Posts are restricted to private (SELF_ONLY) visibility.",
      "Privacy level must be chosen explicitly from the options TikTok returns for the creator.",
    ],
    scopes: ["user.info.basic", "video.publish", "video.upload", "video.list"],
  },
};

export const platformList = PLATFORMS.map((p) => PLATFORM_META[p]);

export const CONTENT_TYPES: { id: ContentTypeId; label: string }[] = [
  { id: "TEXT", label: "Text" },
  { id: "IMAGE", label: "Image" },
  { id: "CAROUSEL", label: "Carousel" },
  { id: "VIDEO", label: "Video" },
  { id: "SHORT_VIDEO", label: "Short / Reel" },
];

export const STATUS_META: Record<string, { label: string; className: string; dot: string }> = {
  DRAFT: { label: "Draft", className: "bg-slate-500/15 text-slate-300 ring-slate-400/20", dot: "bg-slate-400" },
  SCHEDULED: { label: "Scheduled", className: "bg-violet-500/15 text-violet-300 ring-violet-400/25", dot: "bg-violet-400" },
  QUEUED: { label: "Queued", className: "bg-violet-500/15 text-violet-300 ring-violet-400/25", dot: "bg-violet-400" },
  PUBLISHING: { label: "Publishing", className: "bg-cyan-500/15 text-cyan-300 ring-cyan-400/25", dot: "bg-cyan-400 animate-pulse" },
  PROCESSING: { label: "Processing", className: "bg-cyan-500/15 text-cyan-300 ring-cyan-400/25", dot: "bg-cyan-400 animate-pulse" },
  PUBLISHED: { label: "Published", className: "bg-emerald-500/15 text-emerald-300 ring-emerald-400/25", dot: "bg-emerald-400" },
  PARTIALLY_PUBLISHED: { label: "Partially published", className: "bg-amber-500/15 text-amber-300 ring-amber-400/25", dot: "bg-amber-400" },
  FAILED: { label: "Failed", className: "bg-rose-500/15 text-rose-300 ring-rose-400/25", dot: "bg-rose-400" },
  REQUIRES_MANUAL_ACTION: { label: "Requires manual action", className: "bg-orange-500/15 text-orange-300 ring-orange-400/25", dot: "bg-orange-400" },
  CANCELLED: { label: "Cancelled", className: "bg-slate-500/15 text-slate-400 ring-slate-400/20", dot: "bg-slate-500" },
};

export const TIMEZONE = "Asia/Kuala_Lumpur";

/** Distinct chart colours (both Facebook surfaces share a brand colour, so charts need separate shades). */
export const CHART_COLOR: Record<PlatformId, string> = {
  FACEBOOK_PROFILE: "#7cb4ff",
  FACEBOOK_PAGE: "#1877F2",
  INSTAGRAM: "#E1306C",
  THREADS: "#d4d4d8",
  YOUTUBE: "#FF2D55",
  TIKTOK: "#22d3ee",
};
