import { describe, expect, it } from "vitest";
import { normalizeNumberText } from "./number-text";

/** Feed the text one character at a time, as typing does. */
const type = (text: string) =>
  [...text].reduce((value, char) => normalizeNumberText(value + char), "");

describe("normalizeNumberText", () => {
  it.each([
    ["1,234.50", "1234.50"],
    ["1.234,50", "1234.50"],
    ["1,234,567.89", "1234567.89"],
    ["1.234.567,89 ₺", "1234567.89"],
    ["1,234,567", "1234567"],
    ["1.234.567", "1234567"],
    ["12,34,567.5", "1234567.5"],
    ["$ 1,234.50", "1234.50"],
    ["1,234.50 TL.", "1234.50"],
  ])("reads the grouped number %s", (raw, expected) => {
    expect(normalizeNumberText(raw)).toBe(expected);
  });

  it.each([
    ["", ""],
    ["12", "12"],
    ["12,5", "12.5"],
    ["1,234", "1.234"],
    [".5", ".5"],
    ["12a", "12"],
  ])("keeps a lone separator as the decimal one: %s", (raw, expected) => {
    expect(normalizeNumberText(raw)).toBe(expected);
  });

  it("gives the same answer typed as pasted", () => {
    expect(type("1,234.50")).toBe("1234.50");
    expect(type("1.234,50")).toBe("1234.50");
    expect(type("1,234,567.89")).toBe("1234567.89");
  });

  it("drops a stray separator instead of multiplying the amount", () => {
    expect(type("12.5.")).toBe("12.5");
    expect(type("12..5")).toBe("12.5");
    expect(normalizeNumberText("1.2.50")).toBe("1.250");
  });
});
