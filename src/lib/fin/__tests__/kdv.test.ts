import { describe, expect, it } from "vitest";
import { fromGross, fromNet } from "../kdv";

describe("kdv.fromNet", () => {
  it("splits at 20%", () => {
    expect(fromNet(10000, 2000)).toEqual({ net: 10000, kdv: 2000, gross: 12000 });
  });
  it("rounds kdv half away from zero; gross = net + kdv", () => {
    expect(fromNet(1, 5000)).toEqual({ net: 1, kdv: 1, gross: 2 });
    expect(fromNet(-1, 5000)).toEqual({ net: -1, kdv: -1, gross: -2 });
    const s = fromNet(12345, 2000);
    expect(s.gross).toBe(s.net + s.kdv);
    expect(s.kdv).toBe(2469);
  });
  it("0% and 1%/10% rates", () => {
    expect(fromNet(5000, 0)).toEqual({ net: 5000, kdv: 0, gross: 5000 });
    expect(fromNet(5000, 1000)).toEqual({ net: 5000, kdv: 500, gross: 5500 });
    expect(fromNet(5000, 100)).toEqual({ net: 5000, kdv: 50, gross: 5050 });
  });
  it("rejects bad input", () => {
    expect(() => fromNet(1.5, 2000)).toThrow(RangeError);
    expect(() => fromNet(100, -1)).toThrow(RangeError);
    expect(() => fromNet(100, 20.5)).toThrow(RangeError);
  });
});

describe("kdv.fromGross", () => {
  it("splits exact gross", () => {
    expect(fromGross(12000, 2000)).toEqual({ net: 10000, kdv: 2000, gross: 12000 });
  });
  it("rounding of the net: 100.00 gross at 20%", () => {
    // 10000 x 10000 / 12000 = 8333.33 -> 8333
    expect(fromGross(10000, 2000)).toEqual({ net: 8333, kdv: 1667, gross: 10000 });
  });
  it("rounds .5 up on magnitudes for both signs", () => {
    // gross 3 at 100% : 3*10000/20000 = 1.5 -> 2
    expect(fromGross(3, 10000)).toEqual({ net: 2, kdv: 1, gross: 3 });
    expect(fromGross(-3, 10000)).toEqual({ net: -2, kdv: -1, gross: -3 });
  });
  it("gross always equals net + kdv across a sweep", () => {
    for (let g = 1; g < 3000; g += 7) {
      for (const bp of [0, 100, 1000, 2000]) {
        const s = fromGross(g, bp);
        expect(s.net + s.kdv).toBe(g);
        expect(s.gross).toBe(g);
      }
    }
  });
  it("is exact near 2^53", () => {
    const g = 9007199254740991;
    const s = fromGross(g, 2000);
    expect(s.net + s.kdv).toBe(g);
  });
});
