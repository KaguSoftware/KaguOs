import { describe, expect, it } from "vitest";
import { cleanUrl } from "@/lib/clean-url";

describe("cleanUrl", () => {
  it("adds https:// to a bare address so it can't resolve inside KaguOS", () => {
    expect(cleanUrl(" instagram.com/p/abc ")).toBe("https://instagram.com/p/abc");
  });
  it("leaves a full address alone", () => {
    expect(cleanUrl("http://a.co")).toBe("http://a.co");
    expect(cleanUrl("HTTPS://a.co")).toBe("HTTPS://a.co");
  });
  it("turns blank into null", () => {
    expect(cleanUrl("  ")).toBeNull();
    expect(cleanUrl(null)).toBeNull();
  });
});
