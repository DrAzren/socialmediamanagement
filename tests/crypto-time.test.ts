import { describe, expect, it } from "vitest";
import { decrypt, encrypt, pkceChallenge, safeEqual } from "@/lib/crypto";
import { fmtMY, fromMYLocal, myDayKey, toMYLocal } from "@/lib/time";

describe("token encryption", () => {
  it("round-trips and uses a random IV", () => {
    const a = encrypt("secret-token");
    const b = encrypt("secret-token");
    expect(a).not.toBe(b);
    expect(a.startsWith("v1.")).toBe(true);
    expect(a).not.toContain("secret-token");
    expect(decrypt(a)).toBe("secret-token");
  });

  it("detects tampering", () => {
    const parts = encrypt("secret-token").split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decrypt(parts.join("."))).toThrow();
  });

  it("safeEqual and PKCE", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(safeEqual("abc", "abcd")).toBe(false);
    // RFC 7636 Appendix B example
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });
});

describe("Malaysia time (UTC+8, no DST)", () => {
  it("converts wall-clock MYT to UTC and back", () => {
    const d = fromMYLocal("2026-12-21T20:30");
    expect(d.toISOString()).toBe("2026-12-21T12:30:00.000Z");
    expect(toMYLocal(d)).toBe("2026-12-21T20:30");
  });
  it("uses the MYT calendar day", () => {
    expect(myDayKey("2026-12-19T17:00:00Z")).toBe("2026-12-20");
    expect(fmtMY("2026-12-19T01:00:00Z", "HH:mm")).toBe("09:00");
  });
});
