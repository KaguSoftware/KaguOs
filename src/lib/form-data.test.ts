import { describe, expect, it } from "vitest";
import { intField, minorOrNull, oneOf, opt, text, textOrNull } from "./form-data";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
};

describe("form-data", () => {
  it("trims, and has one answer each for a blank field", () => {
    const data = form({ name: "  Kagu  ", blank: "   " });
    expect(text(data, "name")).toBe("Kagu");
    expect([text(data, "blank"), opt(data, "blank"), textOrNull(data, "missing")]).toEqual(["", undefined, null]);
  });

  it("cuts to the limit after trimming", () => {
    expect(textOrNull(form({ name: "  abcdef" }), "name", 3)).toBe("abc");
  });

  it("reads whole numbers only", () => {
    const data = form({ whole: "12", part: "1.5", junk: "x" });
    expect(["whole", "part", "junk", "missing"].map((k) => intField(data, k))).toEqual([12, undefined, undefined, undefined]);
    expect(["100", "0", "1.5", "-1", ""].map(minorOrNull)).toEqual([100, null, null, null, null]);
  });

  it("falls back for a value outside the list", () => {
    expect(oneOf("USD", ["TRY", "USD"], "TRY")).toBe("USD");
    expect(oneOf("BTC", ["TRY", "USD"], "TRY")).toBe("TRY");
    expect(oneOf(null, ["TRY", "USD"], "TRY")).toBe("TRY");
  });
});
