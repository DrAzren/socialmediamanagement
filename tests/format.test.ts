import { describe, expect, it } from "vitest";
import { composeText, countHashtags, normalizeHashtag, parseHashtags, truncate } from "@/lib/platforms/format";

describe("hashtags", () => {
  it("normalises and de-duplicates", () => {
    expect(normalizeHashtag("##Mental Health!")).toBe("#MentalHealth");
    expect(parseHashtags("burnout, #selfcare  #burnout kesihatanMental")).toEqual(["#burnout", "#selfcare", "#kesihatanMental"]);
    expect(normalizeHashtag("   ")).toBe("");
  });
});

describe("composeText", () => {
  const input = { caption: "Rest is productive. #selfcare", hashtags: ["selfcare", "burnout", "mentalhealth"], cta: "Save this." };

  it("does not repeat hashtags already in the caption", () => {
    expect(composeText("FACEBOOK_PAGE", input)).toBe("Rest is productive. #selfcare\n\nSave this.\n\n#burnout #mentalhealth");
  });

  it("Threads gets at most one topic tag", () => {
    expect(composeText("THREADS", { caption: "Rest is productive.", hashtags: ["a", "b"] })).toBe("Rest is productive.\n\n#a");
    expect(countHashtags("THREADS", input)).toBe(1);
  });

  it("YouTube uses the description", () => {
    expect(composeText("YOUTUBE", { caption: "short", description: "Long description", hashtags: ["shorts"] })).toBe("Long description\n\n#shorts");
  });

  it("Instagram caps hashtags at 30", () => {
    const tags = Array.from({ length: 40 }, (_, i) => `tag${i}`);
    expect(countHashtags("INSTAGRAM", { caption: "x", hashtags: tags })).toBe(30);
  });
});

describe("truncate", () => {
  it("cuts on a word boundary with an ellipsis", () => {
    expect(truncate("one two three four five", 16)).toBe("one two three…");
    expect(truncate("abcdefghijklmnop", 8)).toBe("abcdefg…");
    expect(truncate("short", 10)).toBe("short");
  });
});
