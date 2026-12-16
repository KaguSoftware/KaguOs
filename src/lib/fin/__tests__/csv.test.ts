import { describe, expect, it } from "vitest";
import { importHash, mapStatementRows, parseStatement } from "../csv";

describe("parseStatement", () => {
  it("parses comma CSV with CRLF and BOM", () => {
    const r = parseStatement("﻿Date,Amount,Desc\r\n2026-12-14,100.50,Coffee\r\n2026-12-15,-20,Tea\r\n");
    expect(r.headers).toEqual(["Date", "Amount", "Desc"]);
    expect(r.rows).toEqual([["2026-12-14", "100.50", "Coffee"], ["2026-12-15", "-20", "Tea"]]);
  });
  it("auto-detects semicolons (Turkish banks) with comma decimals", () => {
    const r = parseStatement("Tarih;Tutar;Açıklama\n14.12.2026;1.234,56;Havale\n");
    expect(r.rows).toEqual([["14.12.2026", "1.234,56", "Havale"]]);
  });
  it("auto-detects tabs", () => {
    expect(parseStatement("a\tb\n1\t2").rows).toEqual([["1", "2"]]);
  });
  it("quoted fields: delimiters, doubled quotes, newlines inside", () => {
    const r = parseStatement('d,a,desc\n2026-01-01,5,"Hello, ""World""\nline2"\n');
    expect(r.rows).toEqual([["2026-01-01", "5", 'Hello, "World"\nline2']]);
  });
  it("a semicolon inside quotes does not change the delimiter", () => {
    const r = parseStatement('"a;b",c\n1,2');
    expect(r.headers).toEqual(["a;b", "c"]);
  });
  it("skips blank lines, handles missing trailing newline, trims", () => {
    const r = parseStatement("a,b\n\n 1 , 2 \n\n3,4");
    expect(r.rows).toEqual([["1", "2"], ["3", "4"]]);
  });
  it("empty trailing fields and empty input", () => {
    expect(parseStatement("a,b,c\n1,,\n").rows).toEqual([["1", "", ""]]);
    expect(parseStatement("")).toEqual({ headers: [], rows: [] });
  });
  it("handles lone CR line endings", () => {
    expect(parseStatement("a,b\r1,2\r3,4").rows).toEqual([["1", "2"], ["3", "4"]]);
  });
});

describe("mapStatementRows", () => {
  it("single signed amount, TR dates", () => {
    const rows = [["14.12.2026", "1.234,56", "Havale"], ["15.12.2026", "-50,00", "Kafe"]];
    const out = mapStatementRows(rows, { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out.map((r) => [r.date, r.amountMinor, r.description, r.error])).toEqual([
      ["2026-12-14", 123456, "Havale", null],
      ["2026-12-15", -5000, "Kafe", null],
    ]);
    expect(out[0].raw).toBe(rows[0]);
    expect(out[1].rowIndex).toBe(1);
  });
  it("debit/credit columns: credit in (+), debit out (-)", () => {
    const rows = [["2026-01-02", "", "100.00", "Salary"], ["2026-01-03", "25.50", "", "Shop"], ["2026-01-04", "-5", "", "Neg debit"]];
    const out = mapStatementRows(rows, { date: 0, debit: 1, credit: 2, description: 3, dateFormat: "YYYY-MM-DD" });
    expect(out.map((r) => r.amountMinor)).toEqual([10000, -2550, -500]);
  });
  it("MM/DD/YYYY", () => {
    const out = mapStatementRows([["12/31/2026", "1", "x"]], { date: 0, amount: 1, description: 2, dateFormat: "MM/DD/YYYY" });
    expect(out[0].date).toBe("2026-12-31");
  });
  it("per-row errors, no throws", () => {
    const rows = [["31.02.2026", "1", "bad date"], ["01.01.2026", "abc", "bad amt"], ["01.01.2026", "", "no amt"], ["01.01.2026", "5", "ok"]];
    const out = mapStatementRows(rows, { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out.map((r) => r.error !== null)).toEqual([true, true, true, false]);
    expect(out[0].date).toBeNull();
    expect(out[1].amountMinor).toBeNull();
    expect(out[3].amountMinor).toBe(500);
  });
  it("date with time suffix and short rows", () => {
    const out = mapStatementRows([["14.12.2026 10:30:00", "5"]], { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out[0].date).toBe("2026-12-14");
    expect(out[0].description).toBe("");
  });
  it("errors when no amount columns mapped", () => {
    const out = mapStatementRows([["2026-01-01", "x"]], { date: 0, description: 1, dateFormat: "YYYY-MM-DD" });
    expect(out[0].error).toMatch(/amount/i);
  });
  it("rejects wrong date format for the declared format", () => {
    const out = mapStatementRows([["2026-01-01", "1", "x"]], { date: 0, amount: 1, description: 2, dateFormat: "DD.MM.YYYY" });
    expect(out[0].error).toMatch(/date/i);
  });
});

describe("importHash", () => {
  const base = { date: "2026-12-14", amountMinor: 123456, description: "Havale", accountId: "acc-1" };
  it("is stable and 16 hex chars", () => {
    expect(importHash(base)).toBe(importHash({ ...base }));
    expect(importHash(base)).toMatch(/^[0-9a-f]{16}$/);
  });
  it("normalises case and whitespace in the description", () => {
    expect(importHash(base)).toBe(importHash({ ...base, description: "  HAVALE " }));
  });
  it("differs when any field differs", () => {
    const h = importHash(base);
    expect(importHash({ ...base, date: "2026-12-15" })).not.toBe(h);
    expect(importHash({ ...base, amountMinor: 123457 })).not.toBe(h);
    expect(importHash({ ...base, description: "Eft" })).not.toBe(h);
    expect(importHash({ ...base, accountId: "acc-2" })).not.toBe(h);
  });
  it("handles unicode", () => {
    expect(importHash({ ...base, description: "Açıklama ₺" })).toMatch(/^[0-9a-f]{16}$/);
  });
});
