import { describe, expect, it } from "vitest";
import { isoAddDays, isoDaysBetween, isoDaysInMonth, isWeekend, kurFarki, previousDay, resolveRate } from "../fx";
import type { FinFxRate } from "../types";

function row(rate_date: string, currency: string, buying: string | null): FinFxRate {
  return { id: `${rate_date}-${currency}`, rate_date, currency, forex_buying: buying, forex_selling: null, source: "tcmb", fetched_at: "" };
}

describe("date helpers", () => {
  it("isWeekend", () => {
    expect(isWeekend("2026-12-12")).toBe(true); // Sat
    expect(isWeekend("2026-12-13")).toBe(true); // Sun
    expect(isWeekend("2026-12-14")).toBe(false); // Mon
  });
  it("previousDay crosses month/year/leap", () => {
    expect(previousDay("2026-12-14")).toBe("2026-12-13");
    expect(previousDay("2026-01-01")).toBe("2025-12-31");
    expect(previousDay("2028-03-01")).toBe("2028-02-29");
    expect(previousDay("2027-03-01")).toBe("2027-02-28");
  });
  it("add/diff/daysInMonth", () => {
    expect(isoAddDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(isoDaysBetween("2026-12-01", "2026-12-16")).toBe(15);
    expect(isoDaysInMonth(2028, 2)).toBe(29);
    expect(isoDaysInMonth(2100, 2)).toBe(28);
  });
  it("rejects invalid dates", () => {
    expect(() => isWeekend("2026-02-30")).toThrow(RangeError);
    expect(() => isWeekend("12/14/2026")).toThrow(RangeError);
  });
});

describe("resolveRate", () => {
  // Fri 2026-12-11, Mon 2026-12-14 published; Sat 12th / Sun 13th are not.
  const cached = [
    row("2026-12-11", "USD", "34.0000"),
    row("2026-12-14", "USD", "34.1234"),
    row("2026-12-11", "EUR", "37.0000"),
    row("2026-12-10", "GBP", null),
  ];
  it("TRY is identity", () => {
    expect(resolveRate("2026-12-12", "TRY", [])).toEqual({ rate: "1", rateDate: "2026-12-12", source: "identity" });
  });
  it("same-day bulletin", () => {
    expect(resolveRate("2026-12-14", "USD", cached)).toEqual({ rate: "34.1234", rateDate: "2026-12-14", source: "tcmb" });
  });
  it("Saturday and Sunday fall back to Friday", () => {
    expect(resolveRate("2026-12-12", "USD", cached)?.rateDate).toBe("2026-12-11");
    expect(resolveRate("2026-12-13", "USD", cached)).toEqual({ rate: "34.0000", rateDate: "2026-12-11", source: "tcmb" });
  });
  it("holiday gap (multi-day) still resolves as tcmb within lookback", () => {
    const gap = [row("2026-05-22", "USD", "32.0000")];
    expect(resolveRate("2026-05-27", "USD", gap)).toEqual({ rate: "32.0000", rateDate: "2026-05-22", source: "tcmb" });
  });
  it("beyond lookback is tcmb_stale; null when nothing older exists", () => {
    const old = [row("2026-11-01", "USD", "33.0000")];
    expect(resolveRate("2026-12-14", "USD", old)).toEqual({ rate: "33.0000", rateDate: "2026-11-01", source: "tcmb_stale" });
    expect(resolveRate("2026-12-14", "USD", old, 60)?.source).toBe("tcmb");
    expect(resolveRate("2026-10-01", "USD", old)).toBeNull();
    expect(resolveRate("2026-12-14", "USD", [])).toBeNull();
  });
  it("boundary: exactly maxLookbackDays is tcmb, one more is stale", () => {
    const c = [row("2026-12-01", "USD", "33.5000")];
    expect(resolveRate("2026-12-11", "USD", c, 10)?.source).toBe("tcmb");
    expect(resolveRate("2026-12-12", "USD", c, 10)?.source).toBe("tcmb_stale");
  });
  it("skips rows without ForexBuying and other currencies; case-insensitive", () => {
    expect(resolveRate("2026-12-11", "GBP", cached)).toBeNull();
    expect(resolveRate("2026-12-11", "eur", cached)?.rate).toBe("37.0000");
  });
});

describe("kurFarki", () => {
  it("positive when the rate rose (gain)", () => {
    // 1000.00 USD, 34.00 -> 35.00 => +1000.00 TRY = 100000 kuruş
    expect(kurFarki(100000, "34.0000", "35.0000")).toBe(100000);
  });
  it("negative when the rate fell (loss)", () => {
    expect(kurFarki(100000, "35.0000", "34.0000")).toBe(-100000);
  });
  it("zero when unchanged", () => {
    expect(kurFarki(12345, "34.1234", "34.1234")).toBe(0);
  });
  it("is the difference of independently rounded conversions", () => {
    // 50 minor: 1706.17 -> 1706 ; 1720 -> 1720 => 14
    expect(kurFarki(50, "34.1234", "34.4000")).toBe(14);
    // 1 minor: 34.1234 -> 34 ; 35 -> 35 => 1
    expect(kurFarki(1, "34.1234", "35.0000")).toBe(1);
  });
});
