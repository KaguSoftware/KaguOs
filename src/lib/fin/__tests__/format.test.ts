import { describe, expect, it } from "vitest";
import { formatBp, formatDateTR, formatMoney } from "../format";

describe("formatMoney", () => {
  it("TRY symbol after, tr-TR separators", () => {
    expect(formatMoney(123456, "TRY")).toBe("1.234,56 ₺");
    expect(formatMoney(0, "TRY")).toBe("0,00 ₺");
    expect(formatMoney(5, "TRY")).toBe("0,05 ₺");
    expect(formatMoney(100000000, "TRY")).toBe("1.000.000,00 ₺");
    expect(formatMoney(99900, "TRY")).toBe("999,00 ₺");
  });
  it("USD and EUR", () => {
    expect(formatMoney(123456, "USD")).toBe("$1,234.56");
    expect(formatMoney(123456, "EUR")).toBe("€1,234.56");
  });
  it("other currencies use the code after", () => {
    expect(formatMoney(123456, "GBP")).toBe("1,234.56 GBP");
    expect(formatMoney(100, "chf")).toBe("1.00 CHF");
  });
  it("negative -> leading minus", () => {
    expect(formatMoney(-123456, "TRY")).toBe("-1.234,56 ₺");
    expect(formatMoney(-500, "USD")).toBe("-$5.00");
    expect(formatMoney(-1, "GBP")).toBe("-0.01 GBP");
  });
  it("near 2^53 stays exact", () => {
    expect(formatMoney(9007199254740991, "USD")).toBe("$90,071,992,547,409.91");
  });
  it("rejects floats", () => {
    expect(() => formatMoney(1.5, "TRY")).toThrow(RangeError);
  });
});

describe("formatDateTR", () => {
  it("DD.MM.YYYY", () => {
    expect(formatDateTR("2026-12-16")).toBe("16.12.2026");
    expect(formatDateTR("2026-01-05")).toBe("05.01.2026");
  });
  it("accepts a timestamp prefix, rejects junk", () => {
    expect(formatDateTR("2026-12-16T10:00:00Z")).toBe("16.12.2026");
    expect(() => formatDateTR("16.12.2026")).toThrow(RangeError);
  });
});

describe("formatBp", () => {
  it("whole and fractional percents", () => {
    expect(formatBp(2000)).toBe("20%");
    expect(formatBp(1250)).toBe("12.5%");
    expect(formatBp(1205)).toBe("12.05%");
    expect(formatBp(0)).toBe("0%");
    expect(formatBp(10000)).toBe("100%");
    expect(formatBp(50)).toBe("0.5%");
    expect(formatBp(-250)).toBe("-2.5%");
  });
});
