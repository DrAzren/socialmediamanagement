import { describe, expect, it } from "vitest";
import { demoGenerate } from "@/lib/ai/demo";

describe("offline template mode", () => {
  it("is clearly labelled, free and platform-specific", () => {
    const r = demoGenerate({ action: "caption", tone: "EDUCATIONAL", platforms: ["INSTAGRAM", "THREADS", "YOUTUBE"], topic: "Tanda-tanda burnout", text: "", language: "ms", count: 1 } as never, ["INSTAGRAM", "THREADS", "YOUTUBE"]);
    expect(r.demo).toBe(true);
    expect(r.costUsd).toBe(0);
    expect(r.notes).toMatch(/not AI/);
    expect(r.variants.map((v) => v.platform)).toEqual(["INSTAGRAM", "THREADS", "YOUTUBE"]);
    expect(r.variants[2].title).toBeTruthy();
    expect(r.variants[0].caption).toMatch(/Tahukah anda/);
    expect(r.variants[1].hashtags.length).toBeLessThanOrEqual(1);
  });
});
