import { describe, expect, it } from "vitest";
import { anchorDayFor, nextOccurrence, occurrencesBetween, type RecurringShape } from "../recurring";

const monthly = (next_date: string, anchor_day: number | null = null, end_date: string | null = null): RecurringShape => ({
  interval: "monthly", interval_months: 1, anchor_day, next_date, end_date,
});

describe("occurrencesBetween monthly", () => {
  it("clamps to month end without drifting (anchor 31)", () => {
    const r = monthly("2026-01-31", 31);
    expect(occurrencesBetween(r, "2026-01-01", "2026-06-30")).toEqual([
      "2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31", "2026-06-30",
    ]);
  });
  it("leap year February", () => {
    const r = monthly("2028-01-31", 31);
    expect(occurrencesBetween(r, "2028-02-01", "2028-03-01")).toEqual(["2028-02-29"]);
    expect(occurrencesBetween(monthly("2027-01-30", 30), "2027-02-01", "2027-02-28")).toEqual(["2027-02-28"]);
  });
  it("anchor_day null uses next_date's day", () => {
    expect(occurrencesBetween(monthly("2026-03-15"), "2026-03-01", "2026-05-31")).toEqual(["2026-03-15", "2026-04-15", "2026-05-15"]);
  });
  it("crosses the year boundary", () => {
    expect(occurrencesBetween(monthly("2026-11-10"), "2026-11-01", "2027-02-28")).toEqual([
      "2026-11-10", "2026-12-10", "2027-01-10", "2027-02-10",
    ]);
  });
  it("from after next_date starts correctly, inclusive bounds", () => {
    const r = monthly("2026-01-31", 31);
    expect(occurrencesBetween(r, "2026-04-30", "2026-05-31")).toEqual(["2026-04-30", "2026-05-31"]);
    expect(occurrencesBetween(r, "2026-04-01", "2026-04-29")).toEqual([]);
    expect(occurrencesBetween(r, "2026-12-01", "2026-12-01")).toEqual([]);
  });
  it("empty when from > to; excludes dates before next_date", () => {
    expect(occurrencesBetween(monthly("2026-06-10"), "2026-01-01", "2026-05-31")).toEqual([]);
    expect(occurrencesBetween(monthly("2026-06-10"), "2026-07-01", "2026-06-01")).toEqual([]);
  });
});

describe("yearly and custom", () => {
  it("yearly Feb 29 anchor clamps in non-leap years and recovers", () => {
    const r: RecurringShape = { interval: "yearly", interval_months: 12, anchor_day: 29, next_date: "2028-02-29" };
    expect(occurrencesBetween(r, "2028-01-01", "2032-12-31")).toEqual([
      "2028-02-29", "2029-02-28", "2030-02-28", "2031-02-28", "2032-02-29",
    ]);
  });
  it("yearly next occurrence", () => {
    const r: RecurringShape = { interval: "yearly", interval_months: 12, anchor_day: null, next_date: "2027-03-10" };
    expect(nextOccurrence(r, "2027-03-10")).toBe("2028-03-10");
  });
  it("custom every 3 months", () => {
    const r: RecurringShape = { interval: "custom", interval_months: 3, anchor_day: 31, next_date: "2026-01-31" };
    expect(occurrencesBetween(r, "2026-01-01", "2026-12-31")).toEqual(["2026-01-31", "2026-04-30", "2026-07-31", "2026-10-31"]);
  });
  it("custom with bad interval_months throws", () => {
    const r: RecurringShape = { interval: "custom", interval_months: 0, anchor_day: 1, next_date: "2026-01-01" };
    expect(() => occurrencesBetween(r, "2026-01-01", "2026-12-31")).toThrow(RangeError);
  });
});

describe("nextOccurrence", () => {
  it("strictly after", () => {
    const r = monthly("2026-01-31", 31);
    expect(nextOccurrence(r, "2025-12-01")).toBe("2026-01-31");
    expect(nextOccurrence(r, "2026-01-31")).toBe("2026-02-28");
    expect(nextOccurrence(r, "2026-02-28")).toBe("2026-03-31");
    expect(nextOccurrence(r, "2026-02-27")).toBe("2026-02-28");
  });
  it("far in the future matches occurrencesBetween", () => {
    const r = monthly("2026-01-31", 31);
    const all = occurrencesBetween(r, "2026-01-01", "2040-12-31");
    for (const after of ["2030-02-27", "2030-02-28", "2030-03-01", "2039-12-30", "2026-01-31"]) {
      expect(nextOccurrence(r, after)).toBe(all.find((d) => d > after));
    }
  });
  it("custom far future", () => {
    const r: RecurringShape = { interval: "custom", interval_months: 5, anchor_day: 15, next_date: "2026-01-15" };
    const all = occurrencesBetween(r, "2026-01-01", "2036-12-31");
    expect(nextOccurrence(r, "2033-03-14")).toBe(all.find((d) => d > "2033-03-14"));
  });
});

describe("end_date", () => {
  it("stops at end_date (inclusive)", () => {
    const r = monthly("2026-01-15", null, "2026-03-15");
    expect(occurrencesBetween(r, "2026-01-01", "2026-12-31")).toEqual(["2026-01-15", "2026-02-15", "2026-03-15"]);
    expect(nextOccurrence(r, "2026-02-15")).toBe("2026-03-15");
    expect(nextOccurrence(r, "2026-03-15")).toBeNull();
    expect(nextOccurrence(r, "2030-01-01")).toBeNull();
  });
});

describe("anchorDayFor", () => {
  it("a new date moves the charge day", () => {
    expect(anchorDayFor("2027-01-20", 5)).toBe(20);
  });
  it("a date still on the schedule keeps it, month end included", () => {
    expect(anchorDayFor("2027-02-05", 5)).toBe(5);
    expect(anchorDayFor("2027-02-28", 31)).toBe(31);
    expect(anchorDayFor("2027-01-20", null)).toBeNull();
  });
});
