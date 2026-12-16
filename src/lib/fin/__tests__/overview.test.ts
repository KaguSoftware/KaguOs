import { describe, expect, it } from "vitest";
import { buildReminders, computeOverview, type OverviewInput } from "../overview";
import { ACCOUNTS, CATS, RATES, TXS, invoice, payment, reserveEntry, rule, settings } from "./readfixtures";

const TODAY = "2026-12-16";

const input = (o: Partial<OverviewInput> = {}): OverviewInput => ({
  today: TODAY,
  settings: settings({ kdv_declared_through: "2026-11-30" }),
  accounts: ACCOUNTS,
  transactions: TXS,
  categories: CATS,
  reserve: [reserveEntry(30000), reserveEntry(10000), reserveEntry(5000, "void"), reserveEntry(-4000)],
  invoices: [
    invoice("i1", 500000, { counterparty_id: "cp1", due_date: "2026-12-30" }),
    invoice("i2", 10000, { currency: "USD", fx_rate: "28", due_date: "2026-11-01" }),
    invoice("i3", 99999, { status: "paid", due_date: "2026-12-20" }),
    invoice("i4", 50000, { due_date: "2027-02-01" }),
  ],
  payments: [payment("i1", 100000)],
  recurring: [
    rule({ id: "r1", description: "Office", amount_minor: 1700000, next_date: "2026-12-25" }),
    rule({ id: "r2", description: "Claude", currency: "USD", amount_minor: 12000, next_date: "2026-12-18" }),
    rule({ id: "r3", active: false, amount_minor: 1, next_date: "2026-12-20" }),
  ],
  latestRates: RATES,
  counterpartyNames: { cp1: "ACME" },
  ...o,
});

describe("computeOverview", () => {
  const o = computeOverview(input());

  it("per-account balances and bank total", () => {
    expect(o.accounts.map((a) => [a.id, a.balanceMinor, a.balanceTryMinor])).toEqual([
      ["A1", 857000, 857000],
      ["A2", 151000, 4530000], // 1000.00 + 500.00 + 10.00 (30000 TRY at 30) USD
    ]);
    expect(o.bankTryMinor).toBe(5387000);
  });
  it("reserve counts posted entries only", () => {
    expect(o.reserveTryMinor).toBe(36000);
  });
  it("undeclared KDV = income KDV - input KDV since declared_through, reversals netted", () => {
    expect(o.undeclaredKdvTryMinor).toBe(16000); // 20000 - (10000 - 10000 + 4000)
    expect(computeOverview(input({ settings: settings({ kdv_declared_through: null }) })).undeclaredKdvTryMinor).toBe(18000); // + Nov income KDV 2000
  });
  it("undeclared KDV is floored at zero", () => {
    const only = TXS.filter((t) => t.id === "t4");
    expect(computeOverview(input({ transactions: only })).undeclaredKdvTryMinor).toBe(0);
  });
  it("available cash", () => {
    expect(o.availableCashTryMinor).toBe(5387000 - 36000 - 16000);
  });
  it("receivables and overdue", () => {
    expect(o.receivablesTryMinor).toBe(400000 + 280000 + 50000);
    expect(o.overdueTryMinor).toBe(280000);
  });
  it("this month excludes transfers, equity, pending, void; nets the reversal", () => {
    expect(o.thisMonth).toEqual({ inTryMinor: 1620000, outTryMinor: 40000, profitTryMinor: 1580000 });
  });
  it("burn is the mean of the last 3 complete months, runway 1 decimal", () => {
    expect(o.avgBurnTryMinor).toBe(60000);
    expect(o.runwayMonths).toBe(88.9); // 5,335,000 / 60,000
  });
  it("next30 merges recurring occurrences and due invoices by date", () => {
    expect(o.next30.map((n) => [n.date, n.kind, n.direction, n.amountMinor, n.currency, n.amountTryMinor])).toEqual([
      ["2026-12-18", "recurring", "out", 12000, "USD", 360000],
      ["2026-12-25", "recurring", "out", 1700000, "TRY", 1700000],
      ["2026-12-30", "invoice", "in", 400000, "TRY", 400000],
    ]);
    expect(o.next30[2].label).toBe("Invoice INV-i1 - ACME");
  });
  it("runway is null with no burn", () => {
    const r = computeOverview(input({ transactions: [], recurring: [] }));
    expect(r.avgBurnTryMinor).toBe(0);
    expect(r.runwayMonths).toBeNull();
    expect(r.bankTryMinor).toBe(1000000 + 3000000);
  });
  it("missing rate for a foreign account falls back to row TRY amounts", () => {
    const r = computeOverview(input({ latestRates: {} }));
    expect(r.accounts[1].balanceTryMinor).toBe(1500000 + 30000);
  });
});

describe("buildReminders", () => {
  const all = settings({
    reminders: { kdv: { enabled: true, day: 26 }, gecici: { enabled: true, day: 17 }, income_tax: { enabled: true, month: 3, day: 25 } },
  });
  it("next occurrence of each enabled reminder, sorted", () => {
    expect(buildReminders(TODAY, all).map((r) => [r.key, r.due])).toEqual([
      ["kdv", "2026-12-26"],
      ["gecici", "2027-02-17"],
      ["income_tax", "2027-03-25"],
    ]);
  });
  it("off by default", () => {
    expect(buildReminders(TODAY, settings())).toEqual([]);
  });
  it("today counts, passed day rolls over, day clamps to month length", () => {
    const s = (day: number) => settings({ reminders: { kdv: { enabled: true, day }, gecici: { enabled: false, day: 1 }, income_tax: { enabled: false, month: 1, day: 1 } } });
    expect(buildReminders(TODAY, s(16))[0].due).toBe("2026-12-16");
    expect(buildReminders(TODAY, s(10))[0].due).toBe("2027-01-10");
    expect(buildReminders("2027-02-10", s(31))[0].due).toBe("2027-02-28");
  });
  it("gecici in a quarter month before its day stays in that month", () => {
    const g = settings({ reminders: { kdv: { enabled: false, day: 1 }, gecici: { enabled: true, day: 17 }, income_tax: { enabled: false, month: 1, day: 1 } } });
    expect(buildReminders("2027-02-10", g)[0].due).toBe("2027-02-17");
    expect(buildReminders("2027-02-18", g)[0].due).toBe("2027-05-17");
  });
});
