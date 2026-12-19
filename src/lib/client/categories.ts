export const MEDIA_CATEGORIES = [
  { id: "VIDEOS", label: "Videos" },
  { id: "IMAGES", label: "Images" },
  { id: "POSTERS", label: "Posters" },
  { id: "THUMBNAILS", label: "Thumbnails" },
  { id: "REELS", label: "Reels" },
  { id: "EDUCATIONAL", label: "Educational Content" },
  { id: "PERSONAL_BRANDING", label: "Personal Branding" },
  { id: "MENTAL_HEALTH", label: "Mental Health Awareness" },
] as const;
export const CATEGORY_LABEL: Record<string, string> = Object.fromEntries(MEDIA_CATEGORIES.map((c) => [c.id, c.label]));
export const SOURCE_LABEL: Record<string, string> = { UPLOAD: "Upload", HIGGSFIELD: "Higgsfield AI", THUMBNAIL_STUDIO: "Thumbnail Studio", FRAME_EXTRACT: "Video frame", REPURPOSE: "Repurposed clip" };
