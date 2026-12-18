import { describe, expect, it } from "vitest";
import { averageBurn, effectiveHourly, margin, runwayMonths } from "../metrics";

describe("margin", () => {
  it("computes basis points", () => {
    expect(margin(100000, 60000)).toEqual({ marginMinor: 40000, marginBp: 4000 });
    expect(margin(3, 1)).toEqual({ marginMinor: 2, marginBp: 6667 });
  });
  it("negative margin and no revenue", () => {
    expect(margin(100000, 150000)).toEqual({ marginMinor: -50000, marginBp: -5000 });
    expect(margin(0, 500)).toEqual({ marginMinor: -500, marginBp: null });
  });
});

describe("runwayMonths", () => {
  it("available / average burn, 1 decimal", () => {
    expect(runwayMonths(900000, [100000, 200000, 300000])).toBe(4.5);
    expect(runwayMonths(100000, [300000, 300000, 300000])).toBe(0.3);
  });
  it("null when burn is zero or negative", () => {
    expect(runwayMonths(900000, [0, 0, 0])).toBeNull();
    expect(runwayMonths(900000, [-10, 0, 0])).toBeNull();
    expect(runwayMonths(900000, [])).toBeNull();
  });
  it("0 when no cash left", () => {
    expect(runwayMonths(-5, [1000])).toBe(0);
  });
  it("averageBurn rounds", () => {
    expect(averageBurn([1, 1, 2])).toBe(1);
    expect(averageBurn([100000, 200000, 300000])).toBe(200000);
  });
});

describe("effectiveHourly", () => {
  it("revenue per hour rounded", () => {
    expect(effectiveHourly(100000, 40)).toBe(2500);
    expect(effectiveHourly(100001, 3)).toBe(33334);
  });
  it("null without positive hours", () => {
    expect(effectiveHourly(100000, null)).toBeNull();
    expect(effectiveHourly(100000, 0)).toBeNull();
  });
});
