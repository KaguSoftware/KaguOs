import { describe, expect, it } from "vitest";
import { dayAfterKey } from "./calendar-keys";

describe("dayAfterKey", () => {
  // 2026-12-28 is a Monday.
  it.each([
    ["2026-12-31", "ArrowRight", "2027-01-01"],
    ["2026-12-28", "ArrowUp", "2026-12-21"],
    ["2026-12-28", "ArrowDown", "2027-01-04"],
    ["2026-12-30", "Home", "2026-12-28"],
    ["2026-12-30", "End", "2027-01-03"],
    ["2026-12-28", "Home", "2026-12-28"],
    ["2027-01-31", "PageDown", "2027-02-28"],
    ["2027-01-15", "PageUp", "2026-12-15"],
  ])("%s + %s → %s", (from, key, to) => {
    expect(dayAfterKey(from, key)).toBe(to);
  });

  it("follows the reading direction", () => {
    expect(dayAfterKey("2026-12-28", "ArrowLeft", true)).toBe("2026-12-29");
    expect(dayAfterKey("2026-12-28", "ArrowRight", true)).toBe("2026-12-27");
  });

  it("leaves other keys alone", () => {
    expect(dayAfterKey("2026-12-28", "Enter")).toBeNull();
  });
});
