import { describe, expect, it } from "vitest";
import { availableCash, reserveFor } from "../reserve";

describe("reserveFor", () => {
  it("25% of income", () => {
    expect(reserveFor(100000, 2500)).toBe(25000);
  });
  it("rounds half away from zero", () => {
    expect(reserveFor(2, 2500)).toBe(1); // 0.5 -> 1
    expect(reserveFor(-2, 2500)).toBe(-1);
    expect(reserveFor(1, 2500)).toBe(0); // 0.25
  });
  it("0% and 100%", () => {
    expect(reserveFor(12345, 0)).toBe(0);
    expect(reserveFor(12345, 10000)).toBe(12345);
  });
});

describe("availableCash", () => {
  it("bank - reserve - undeclared kdv", () => {
    expect(availableCash({ bankTryMinor: 1000000, reserveTryMinor: 250000, undeclaredKdvTryMinor: 100000 })).toBe(650000);
  });
  it("can be negative", () => {
    expect(availableCash({ bankTryMinor: 100, reserveTryMinor: 200, undeclaredKdvTryMinor: 0 })).toBe(-100);
  });
  it("rejects floats", () => {
    expect(() => availableCash({ bankTryMinor: 1.5, reserveTryMinor: 0, undeclaredKdvTryMinor: 0 })).toThrow(RangeError);
  });
});
