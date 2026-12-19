import { describe, expect, it } from "vitest";
import { hasErrors, validatePlatform } from "@/lib/platforms/validate";

const MB = 1024 * 1024;
const vertical = { type: "VIDEO" as const, mimeType: "video/mp4", sizeBytes: 20 * MB, width: 1080, height: 1920, durationSec: 30 };

describe("validatePlatform", () => {
  it("accepts a valid TikTok vertical video once privacy is chosen", () => {
    const base = { platform: "TIKTOK" as const, contentType: "SHORT_VIDEO" as const, media: [vertical], caption: "Hi", hashtags: [] };
    expect(validatePlatform(base).some((i) => i.field === "settings" && i.level === "error")).toBe(true);
    expect(hasErrors(validatePlatform({ ...base, settings: { privacyLevel: "SELF_ONLY" } }))).toBe(false);
  });

  it("requires a YouTube title and rejects angle brackets", () => {
    const issues = validatePlatform({ platform: "YOUTUBE", contentType: "VIDEO", media: [vertical], caption: "x", hashtags: [], title: "" });
    expect(issues.some((i) => i.field === "title" && i.level === "error")).toBe(true);
    const bad = validatePlatform({ platform: "YOUTUBE", contentType: "VIDEO", media: [vertical], caption: "x", hashtags: [], title: "<b>hi</b>" });
    expect(bad.some((i) => i.message.includes("'<'"))).toBe(true);
  });

  it("rejects Threads text over 500 characters", () => {
    const issues = validatePlatform({ platform: "THREADS", contentType: "TEXT", media: [], caption: "a".repeat(501), hashtags: [] });
    expect(issues.some((i) => i.field === "caption" && i.level === "error")).toBe(true);
  });

  it("Instagram needs media", () => {
    const issues = validatePlatform({ platform: "INSTAGRAM", contentType: "TEXT", media: [], caption: "text only", hashtags: [] });
    expect(hasErrors(issues)).toBe(true);
  });

  it("flags videos that are too long for TikTok", () => {
    const issues = validatePlatform({ platform: "TIKTOK", contentType: "VIDEO", media: [{ ...vertical, durationSec: 4000 }], caption: "", hashtags: [] });
    expect(hasErrors(issues)).toBe(true);
  });

  it("warns about wrong aspect ratio for Reels", () => {
    const issues = validatePlatform({ platform: "INSTAGRAM", contentType: "SHORT_VIDEO", media: [{ ...vertical, width: 1920, height: 1080 }], caption: "x", hashtags: [] });
    expect(issues.some((i) => i.level !== "info" && /vertical 9:16/.test(i.message))).toBe(true);
  });
});
