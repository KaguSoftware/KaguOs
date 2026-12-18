/**
 * "Money and totals add up" for KaguOS Finance.
 *
 * The QA case with this name in KaguOS (P0 · money) belongs to the Touch Padel
 * client project, not to this repo. This is KaguOS Finance's own version of it:
 * every total a screen shows must be the plain sum of the rows behind it, with
 * pending and voided rows never counted, reversals cancelling their original,
 * transfers and partner draws outside income/expense, and foreign currency
 * counted at its stored TRY value.
 */
import { describe, expect, it } from "vitest";
import { expensesByCategory, monthlyInOut, pnlReport } from "../reports";
import { CATS, TXS, tx } from "./readfixtures";

const MONTHS = ["2026-09", "2026-10", "2026-11", "2026-12"];

describe("money and totals add up", () => {
  const inOut = monthlyInOut(TXS, CATS, MONTHS);
  const byMonth = Object.fromEntries(inOut.map((m) => [m.month, m]));

  it("monthly money in / out matches the rows, worked out by hand", () => {
    // Dec in: t1 1,200.00 + t8 $500 stored as 15,000.00 TL. Transfer t9 and draw t10 are not income.
    expect(byMonth["2026-12"].inTryMinor).toBe(120000 + 1500000);
    // Dec out: t2 600.00, reversed by t3 (-600.00), plus t4 400.00. Pending t11 and void t12 never count.
    expect(byMonth["2026-12"].outTryMinor).toBe(60000 - 60000 + 40000);
    expect(byMonth["2026-11"]).toEqual({ month: "2026-11", inTryMinor: 12000, outTryMinor: 90000 });
    expect(byMonth["2026-10"]).toEqual({ month: "2026-10", inTryMinor: 0, outTryMinor: 30000 });
    expect(byMonth["2026-09"]).toEqual({ month: "2026-09", inTryMinor: 0, outTryMinor: 60000 });
  });

  it("expenses by category add up to the month's money out", () => {
    for (const m of expensesByCategory(TXS, CATS, MONTHS)) {
      const sum = Object.values(m.byCategory).reduce((s, v) => s + v, 0);
      expect(sum).toBe(byMonth[m.month].outTryMinor);
    }
  });

  it("P&L: rows add up to the totals, and profit = income − expenses, every month", () => {
    const pnl = pnlReport(TXS, CATS, "2026-09", "2026-12");
    const sumKind = (k: "income" | "expense") => pnl.rows.filter((r) => r.kind === k).reduce((s, r) => s + r.total, 0);
    expect(sumKind("income")).toBe(pnl.totals.income);
    expect(sumKind("expense")).toBe(pnl.totals.expense);
    expect(pnl.totals.profit).toBe(pnl.totals.income - pnl.totals.expense);
    for (const m of MONTHS) {
      const t = pnl.totals.byMonth[m];
      expect(t.profit).toBe(t.income - t.expense);
      const rowSum = (k: "income" | "expense") => pnl.rows.filter((r) => r.kind === k).reduce((s, r) => s + r.byMonth[m], 0);
      expect(rowSum("income")).toBe(t.income);
      expect(rowSum("expense")).toBe(t.expense);
    }
    // Ex-KDV in December: income 1,000.00 net + 15,000.00; expenses 500 − 500 + 360.
    expect(pnl.totals.byMonth["2026-12"]).toEqual({ income: 1600000, expense: 36000, profit: 1564000 });
  });

  it("the period total is the sum of its months", () => {
    const pnl = pnlReport(TXS, CATS, "2026-09", "2026-12");
    const months = Object.values(pnl.totals.byMonth);
    expect(months.reduce((s, m) => s + m.income, 0)).toBe(pnl.totals.income);
    expect(months.reduce((s, m) => s + m.expense, 0)).toBe(pnl.totals.expense);
  });

  it("stays exact in kuruş: no float drift over many small amounts", () => {
    // 1,000 rows of 0.10 TL and 0.20 TL. With floats 0.1 + 0.2 drifts; in minor units it can't.
    const rows = Array.from({ length: 1000 }, (_, i) =>
      tx(`s${i}`, "2026-12-15", i % 2 ? "out" : "in", "A1", i % 2 ? 20 : 10, { category_id: i % 2 ? "exp" : "inc" }),
    );
    const [dec] = monthlyInOut(rows, CATS, ["2026-12"]);
    expect(dec.inTryMinor).toBe(500 * 10);
    expect(dec.outTryMinor).toBe(500 * 20);
    expect(Number.isInteger(dec.inTryMinor) && Number.isInteger(dec.outTryMinor)).toBe(true);
  });
});
