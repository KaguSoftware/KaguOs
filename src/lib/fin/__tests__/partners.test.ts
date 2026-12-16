import { describe, expect, it } from "vitest";
import { allocateProfit, partnerBalance } from "../partners";

const sum = (a: { amountMinor: number }[]) => a.reduce((s, x) => s + x.amountMinor, 0);

describe("allocateProfit", () => {
  it("splits 50/50 evenly", () => {
    expect(allocateProfit(10000, [{ id: "a", share_bp: 5000 }, { id: "b", share_bp: 5000 }])).toEqual([
      { id: "a", amountMinor: 5000 }, { id: "b", amountMinor: 5000 },
    ]);
  });
  it("odd cent goes to the smaller id on a tie; input order kept", () => {
    const r = allocateProfit(10001, [{ id: "b", share_bp: 5000 }, { id: "a", share_bp: 5000 }]);
    expect(r).toEqual([{ id: "b", amountMinor: 5000 }, { id: "a", amountMinor: 5001 }]);
    expect(sum(r)).toBe(10001);
  });
  it("largest remainder wins the leftover", () => {
    const r = allocateProfit(100, [{ id: "a", share_bp: 3333 }, { id: "b", share_bp: 3333 }, { id: "c", share_bp: 3334 }]);
    expect(sum(r)).toBe(100);
    expect(r.find((x) => x.id === "c")?.amountMinor).toBe(34);
  });
  it("negative profit (loss) sums exactly and mirrors positive", () => {
    const p = [{ id: "a", share_bp: 3333 }, { id: "b", share_bp: 3333 }, { id: "c", share_bp: 3334 }];
    const pos = allocateProfit(100, p);
    const neg = allocateProfit(-100, p);
    expect(sum(neg)).toBe(-100);
    expect(neg.map((x) => x.amountMinor)).toEqual(pos.map((x) => -x.amountMinor));
  });
  it("zero profit and no partners", () => {
    expect(allocateProfit(0, [{ id: "a", share_bp: 10000 }])).toEqual([{ id: "a", amountMinor: 0 }]);
    expect(allocateProfit(100, [])).toEqual([]);
  });
  it("normalises shares not summing to 10000", () => {
    const r = allocateProfit(1000, [{ id: "a", share_bp: 2000 }, { id: "b", share_bp: 3000 }]);
    expect(r).toEqual([{ id: "a", amountMinor: 400 }, { id: "b", amountMinor: 600 }]);
  });
  it("zero-share partner gets nothing, never the leftover", () => {
    const r = allocateProfit(1, [{ id: "a", share_bp: 0 }, { id: "b", share_bp: 10000 }]);
    expect(r).toEqual([{ id: "a", amountMinor: 0 }, { id: "b", amountMinor: 1 }]);
  });
  it("all-zero shares throw for a non-zero profit", () => {
    expect(() => allocateProfit(5, [{ id: "a", share_bp: 0 }])).toThrow(RangeError);
  });
  it("always sums exactly across a sweep", () => {
    const p = [{ id: "x", share_bp: 3333 }, { id: "y", share_bp: 3333 }, { id: "z", share_bp: 3334 }];
    for (let v = -500; v <= 500; v += 7) expect(sum(allocateProfit(v, p))).toBe(v);
  });
  it("huge profit near 2^53", () => {
    const r = allocateProfit(9007199254740991, [{ id: "a", share_bp: 5000 }, { id: "b", share_bp: 5000 }]);
    expect(r.map((x) => BigInt(x.amountMinor)).reduce((s, x) => s + x, BigInt(0))).toBe(BigInt(9007199254740991));
    expect(r[0].amountMinor).toBe(4503599627370496); // equal remainders: extra unit to the smaller id "a"
  });
  it("rejects invalid shares", () => {
    expect(() => allocateProfit(100, [{ id: "a", share_bp: -1 }])).toThrow(RangeError);
    expect(() => allocateProfit(1.5, [{ id: "a", share_bp: 1 }])).toThrow(RangeError);
  });
});

describe("partnerBalance", () => {
  it("sums posted only", () => {
    expect(partnerBalance([
      { amount_minor: 1000, status: "posted" },
      { amount_minor: -300, status: "posted" },
      { amount_minor: 99999, status: "void" },
    ])).toBe(700);
  });
  it("empty is 0", () => {
    expect(partnerBalance([])).toBe(0);
  });
});
