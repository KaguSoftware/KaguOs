import { describe, expect, it } from "vitest";
import {
  accountantExportRows, ACCOUNTANT_COLUMNS, cashBalanceSeries, cashflowReport, clientProfitability, decimalString,
  expensesByCategory, monthlyInOut, pnlReport, projectProfitability, toCsv,
} from "../reports";
import { ACCOUNTS, CATS, RATES, TXS, counterparty, invoice, payment, project, tx } from "./readfixtures";

describe("monthlyInOut", () => {
  it("P&L-signed gross totals per month", () => {
    expect(monthlyInOut(TXS, CATS, ["2026-09", "2026-11", "2026-12"])).toEqual([
      { month: "2026-09", inTryMinor: 0, outTryMinor: 60000 },
      { month: "2026-11", inTryMinor: 12000, outTryMinor: 90000 },
      { month: "2026-12", inTryMinor: 1620000, outTryMinor: 40000 },
    ]);
  });
  it("reversal of an uncategorised income row nets it out", () => {
    const rows = [tx("a", "2026-05-01", "in", "A1", 1000), tx("b", "2026-05-02", "out", "A1", 1000, { reverses_id: "a" })];
    expect(monthlyInOut(rows, [], ["2026-05"])).toEqual([{ month: "2026-05", inTryMinor: 0, outTryMinor: 0 }]);
  });
});

describe("cashBalanceSeries", () => {
  it("month-end TRY balance across accounts", () => {
    const r = cashBalanceSeries({ accounts: ACCOUNTS, transactions: TXS, latestRates: RATES, months: ["2026-09", "2026-11", "2026-12"] });
    expect(r.map((x) => x.balanceTryMinor)).toEqual([3940000, 3832000, 5387000]);
  });
  it("opening balance only counts once its date has passed", () => {
    const acc = [{ ...ACCOUNTS[0], opening_date: "2026-11-15" }];
    const r = cashBalanceSeries({ accounts: acc, transactions: [], latestRates: {}, months: ["2026-10", "2026-11"] });
    expect(r.map((x) => x.balanceTryMinor)).toEqual([0, 1000000]);
  });
});

describe("expensesByCategory", () => {
  it("nets reversals and buckets uncategorised", () => {
    const extra = [...TXS, tx("u", "2026-12-20", "out", "A1", 5000)];
    const r = expensesByCategory(extra, CATS, ["2026-11", "2026-12"]);
    expect(r[0].byCategory).toEqual({ exp: 90000 });
    expect(r[1].byCategory).toEqual({ exp: 40000, uncategorized: 5000 });
  });
});

describe("pnlReport", () => {
  const r = pnlReport(TXS, CATS, "2026-11", "2026-12");
  it("is ex-KDV, signed, with transfers and equity excluded", () => {
    expect(r.rows.map((x) => [x.categoryId, x.kind, x.byMonth["2026-11"], x.byMonth["2026-12"], x.total])).toEqual([
      ["inc", "income", 10000, 1600000, 1610000],
      ["exp", "expense", 90000, 36000, 126000],
    ]);
    expect(r.totals.income).toBe(1610000);
    expect(r.totals.expense).toBe(126000);
    expect(r.totals.profit).toBe(1484000);
    expect(r.totals.byMonth["2026-12"]).toEqual({ income: 1600000, expense: 36000, profit: 1564000 });
  });
  it("limits to the month range", () => {
    expect(pnlReport(TXS, CATS, "2026-12", "2026-12").totals.expense).toBe(36000);
  });
});

describe("cashflowReport", () => {
  it("actual cash by category name, equity included, transfers excluded", () => {
    const [dec] = cashflowReport(TXS, CATS, ACCOUNTS, "2026-12", "2026-12").months;
    expect(dec.inByCategory).toEqual({ Income: 1620000, Expenses: 60000 });
    expect(dec.outByCategory).toEqual({ Expenses: 100000, Draw: 25000 });
    expect(dec.net).toBe(1555000);
  });
});

describe("profitability", () => {
  const input = {
    projects: [project("p1", { name: "Site", counterparty_id: "cp1", contract_value_minor: 1000000, hours: 50 }), project("p2", { currency: "USD" })],
    counterparties: [counterparty("cp1", "ACME"), counterparty("cp2", "Idle")],
    invoices: [
      invoice("i1", 500000, { counterparty_id: "cp1", fin_project_id: "p1" }),
      invoice("i2", 10000, { counterparty_id: "cp1", currency: "USD", fx_rate: "28", fin_project_id: "p1" }),
      invoice("i3", 1, { counterparty_id: "cp1", fin_project_id: "p1", status: "draft" }),
    ],
    payments: [payment("i1", 100000)],
    transactions: TXS,
    categories: CATS,
  };
  it("project rows", () => {
    const [p1, p2] = projectProfitability(input);
    expect(p1).toMatchObject({
      projectId: "p1", client: "ACME", currency: "TRY", contractMinor: 1000000, invoicedMinor: 500000, paidMinor: 100000,
      outstandingMinor: 400000, revenueTryMinor: 100000, directCostTryMinor: 36000, marginTryMinor: 64000, marginBp: 6400,
      hours: 50, effectiveHourlyTryMinor: 2000,
    });
    expect(p2).toMatchObject({ client: null, invoicedMinor: 0, revenueTryMinor: 0, marginBp: null, effectiveHourlyTryMinor: null });
  });
  it("client rows skip empty counterparties", () => {
    const rows = clientProfitability(input);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      counterpartyId: "cp1", projectCount: 1, invoicedTryMinor: 780000, paidTryMinor: 100000, outstandingTryMinor: 680000,
      revenueTryMinor: 100000, directCostTryMinor: 36000, marginBp: 6400, hours: 50, effectiveHourlyTryMinor: 2000,
    });
  });
});

describe("decimalString and toCsv", () => {
  it("plain decimals", () => {
    expect(decimalString(123456)).toBe("1234.56");
    expect(decimalString(5)).toBe("0.05");
    expect(decimalString(-5)).toBe("-0.05");
    expect(decimalString(0)).toBe("0.00");
  });
  it("BOM, CRLF, RFC 4180 quoting", () => {
    const csv = toCsv([{ a: "x", b: 'say "hi", ok' }, { a: "line\nbreak", b: "" }]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.slice(1)).toBe('a,b\r\nx,"say ""hi"", ok"\r\n"line\nbreak",');
  });
  it("empty input is just the BOM", () => {
    expect(toCsv([])).toBe(String.fromCharCode(0xfeff));
  });
});

describe("accountantExportRows", () => {
  const rows = accountantExportRows({
    month: "2026-12",
    transactions: TXS.map((t) => (t.id === "t1" ? { ...t, kdv_bp: 2000 } : t)),
    categories: CATS,
    counterparties: [counterparty("cp1", "ACME")],
    invoices: [invoice("i1", 120000, { official_number: "GIB2026000001", internal_number: "KS-0001" })],
    payments: [payment("i1", 120000, { transaction_id: "t1" })],
  });
  it("only posted rows of the month, by date, with every column", () => {
    expect(rows.map((r) => r.date)).toEqual(["2026-12-05", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"]);
    for (const r of rows) expect(Object.keys(r)).toEqual([...ACCOUNTANT_COLUMNS]);
  });
  it("income row with KDV and invoice link", () => {
    expect(rows[0]).toEqual({
      date: "2026-12-05", direction: "in", description: 'Payment, "ACME"', counterparty: "ACME", category: "Income", currency: "TRY",
      amount: "1200.00", net: "1000.00", kdv_rate: "20", kdv: "200.00", gross: "1200.00", fx_rate: "", fx_rate_date: "", fx_source: "",
      amount_try: "1200.00", official_invoice_no: "GIB2026000001", internal_invoice_no: "KS-0001", status: "posted",
    });
  });
  it("reversal and foreign-currency rows", () => {
    expect(rows[2].status).toBe("reversal");
    expect(rows[4]).toMatchObject({ currency: "USD", amount: "500.00", net: "500.00", kdv: "0.00", fx_rate: "30", fx_rate_date: "2026-12-10", fx_source: "tcmb", amount_try: "15000.00" });
    expect(rows[3].kdv_rate).toBe("10");
  });
  it("feeds toCsv with a quoted description", () => {
    expect(toCsv(rows).split("\r\n")[1]).toContain('"Payment, ""ACME"""');
  });
});
