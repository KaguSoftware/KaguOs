import { describe, expect, it } from "vitest";
import {
  applyBp, assertMinor, convertMinor, parseMajor, parseTypedAmount, rateToMicro, roundDiv, sumMinor,
} from "../money";

describe("assertMinor", () => {
  it("accepts safe integers", () => {
    expect(assertMinor(0)).toBe(0);
    expect(assertMinor(-5)).toBe(-5);
    expect(assertMinor(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
  });
  it("rejects floats, NaN, Infinity and unsafe", () => {
    for (const bad of [1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, 2 ** 53]) {
      expect(() => assertMinor(bad)).toThrow(RangeError);
    }
  });
});

describe("roundDiv (half away from zero)", () => {
  it("rounds .5 away from zero for both signs", () => {
    expect(roundDiv(BigInt(5), BigInt(2))).toBe(BigInt(3));
    expect(roundDiv(-BigInt(5), BigInt(2))).toBe(-BigInt(3));
    expect(roundDiv(BigInt(25), BigInt(10))).toBe(BigInt(3));
    expect(roundDiv(-BigInt(25), BigInt(10))).toBe(-BigInt(3));
    expect(roundDiv(BigInt(5), -BigInt(2))).toBe(-BigInt(3));
    expect(roundDiv(-BigInt(5), -BigInt(2))).toBe(BigInt(3));
  });
  it("rounds below .5 toward zero", () => {
    expect(roundDiv(BigInt(24), BigInt(10))).toBe(BigInt(2));
    expect(roundDiv(-BigInt(24), BigInt(10))).toBe(-BigInt(2));
    expect(roundDiv(BigInt(1), BigInt(3))).toBe(BigInt(0));
    expect(roundDiv(BigInt(2), BigInt(3))).toBe(BigInt(1));
    expect(roundDiv(-BigInt(2), BigInt(3))).toBe(-BigInt(1));
  });
  it("is exact on exact division and zero", () => {
    expect(roundDiv(BigInt(10), BigInt(5))).toBe(BigInt(2));
    expect(roundDiv(BigInt(0), BigInt(7))).toBe(BigInt(0));
    expect(roundDiv(-BigInt(10), BigInt(5))).toBe(-BigInt(2));
  });
  it("throws on zero denominator", () => {
    expect(() => roundDiv(BigInt(1), BigInt(0))).toThrow(RangeError);
  });
});

describe("parseMajor", () => {
  it.each([
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["1234.56", 123456],
    ["1234,56", 123456],
    ["1234", 123400],
    ["-12,5", -1250],
    ["+7", 700],
    ["0,05", 5],
    ["0.5", 50],
    ["1.234.567,89", 123456789],
    ["1,234,567.89", 123456789],
    ["1.234", 123400],
    ["1,234", 123400],
    ["12.345.678", 1234567800],
    ["  99,9  ", 9990],
    ["1 234,56", 123456],
    ["-0", 0],
  ])("parses %s", (input, expected) => {
    expect(parseMajor(input)).toBe(expected);
  });
  it.each(["", "abc", "12,345,6", "1.2.3", "1,234.567", "1.234,567", "--1", "1e5", "12.", ",5", "1.23.456,78", "12,3,4", "1,2345", "0.123"])(
    "rejects %j",
    (input) => {
      expect(() => parseMajor(input)).toThrow(RangeError);
    }
  );
  it("handles huge values near 2^53 and rejects beyond", () => {
    expect(parseMajor("90071992547409,91")).toBe(9007199254740991);
    expect(() => parseMajor("90071992547409,92")).toThrow(RangeError);
    expect(() => parseMajor("99999999999999999999")).toThrow(RangeError);
  });
  it("never goes through float: 0.07 and 1.15 are exact", () => {
    expect(parseMajor("0.07")).toBe(7);
    expect(parseMajor("1.15")).toBe(115);
    expect(parseMajor("4.35")).toBe(435);
  });
});

describe("rateToMicro", () => {
  it("scales decimal strings", () => {
    expect(rateToMicro("34.1234")).toBe(BigInt(34123400));
    expect(rateToMicro("1")).toBe(BigInt(1000000));
    expect(rateToMicro("0.000001")).toBe(BigInt(1));
    expect(rateToMicro("34.123456")).toBe(BigInt(34123456));
  });
  it("rejects bad input, 7dp, zero and negatives", () => {
    for (const bad of ["", "abc", "-1", "0", "1.1234567", "1,5", " "]) {
      expect(() => rateToMicro(bad)).toThrow(RangeError);
    }
  });
});

describe("convertMinor", () => {
  it("converts and rounds half away from zero", () => {
    expect(convertMinor(10000, "34.1234")).toBe(341234);
    expect(convertMinor(1, "0.5")).toBe(1); // 0.5 -> 1
    expect(convertMinor(-1, "0.5")).toBe(-1);
    expect(convertMinor(1, "0.499999")).toBe(0);
    expect(convertMinor(3, "1.5")).toBe(5); // 4.5 -> 5
    expect(convertMinor(-3, "1.5")).toBe(-5);
  });
  it("identity at rate 1", () => {
    expect(convertMinor(123456, "1")).toBe(123456);
  });
  it("is exact near 2^53 (no float loss)", () => {
    expect(convertMinor(9007199254740991, "1")).toBe(9007199254740991);
    expect(convertMinor(9007199254740990, "1.000000")).toBe(9007199254740990);
  });
  it("throws when the result is not safe", () => {
    expect(() => convertMinor(9007199254740991, "2")).toThrow(RangeError);
    expect(() => convertMinor(1.5, "2")).toThrow(RangeError);
  });
});

describe("applyBp", () => {
  it("applies basis points with rounding", () => {
    expect(applyBp(10000, 2000)).toBe(2000);
    expect(applyBp(1, 5000)).toBe(1); // 0.5 -> 1
    expect(applyBp(-1, 5000)).toBe(-1);
    expect(applyBp(999, 2000)).toBe(200); // 199.8
    expect(applyBp(0, 2500)).toBe(0);
  });
  it("rejects non-integer bp", () => {
    expect(() => applyBp(100, 12.5)).toThrow(RangeError);
  });
});

describe("sumMinor", () => {
  it("sums exactly", () => {
    expect(sumMinor([])).toBe(0);
    expect(sumMinor([1, 2, -3, 10])).toBe(10);
    expect(sumMinor([Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER, 5])).toBe(5);
  });
  it("throws on overflow or float", () => {
    expect(() => sumMinor([Number.MAX_SAFE_INTEGER, 1])).toThrow(RangeError);
    expect(() => sumMinor([0.5])).toThrow(RangeError);
  });
});

describe("rates arriving as JSON numbers (PostgREST numeric)", () => {
  it("convertMinor accepts a number rate exactly like the string", () => {
    expect(convertMinor(12000, 51.1883)).toBe(convertMinor(12000, "51.1883"));
    expect(convertMinor(12000, 51.1883)).toBe(614260);
  });
  it("rateToMicro accepts integers and decimals", () => {
    expect(rateToMicro(1)).toBe(BigInt(1000000));
    expect(rateToMicro(54.885)).toBe(BigInt(54885000));
  });
  it("refuses exponent forms and non-finite numbers", () => {
    expect(() => rateToMicro(1e-7)).toThrow(RangeError);
    expect(() => rateToMicro(Number.NaN)).toThrow(RangeError);
  });
});

describe("parseTypedAmount", () => {
  it.each([
    ["17.000", 1700000], ["12.345", 1234500], ["1.234,56", 123456], ["1,234.56", 123456],
    ["12,5", 1250], ["12.", 1200], [".5", 50], ["0.345", 35], ["", null], [".", null],
  ])("%s", (typed, minor) => {
    expect(parseTypedAmount(typed)).toBe(minor);
  });
});
