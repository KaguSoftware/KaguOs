import { describe, expect, it } from "vitest";
import { installmentState, openPayments, paidNotInBooks, scheduleTotals, toMinor, type ScheduleRow } from "../schedule";

const row = (id: string, amount: number | string, due_on: string, o: Partial<ScheduleRow> = {}): ScheduleRow => ({
  id, plan_id: "plan1", project_id: "proj", seq: 1, label: null, amount, due_on, status: "scheduled", paid_on: null, ...o,
});

describe("toMinor", () => {
  it("parses decimal major units without float drift", () => {
    expect(toMinor(1500)).toBe(150000);
    expect(toMinor("2500.5")).toBe(250050);
    expect(toMinor("0.29")).toBe(29);
    expect(toMinor("1.005")).toBe(101);
    expect(() => toMinor("abc")).toThrow(RangeError);
  });
});

describe("installmentState", () => {
  const today = "2026-12-18";
  it("paid and waived win over dates", () => {
    expect(installmentState({ status: "paid", due_on: "2026-01-01" }, today)).toBe("paid");
    expect(installmentState({ status: "waived", due_on: "2026-01-01" }, today)).toBe("waived");
  });
  it("overdue, due soon, upcoming", () => {
    expect(installmentState({ status: "scheduled", due_on: "2026-12-17" }, today)).toBe("overdue");
    expect(installmentState({ status: "invoiced", due_on: "2026-12-18" }, today)).toBe("due_soon");
    expect(installmentState({ status: "scheduled", due_on: "2027-01-01" }, today)).toBe("due_soon");
    expect(installmentState({ status: "scheduled", due_on: "2027-01-02" }, today)).toBe("upcoming");
  });
});

describe("paidNotInBooks", () => {
  it("flags a paid row with no ledger link", () => {
    expect(paidNotInBooks({ status: "paid", fin_transaction_id: null })).toBe(true);
    expect(paidNotInBooks({ status: "paid", fin_transaction_id: "t1" })).toBe(false);
    expect(paidNotInBooks({ status: "scheduled" })).toBe(false);
  });
});

describe("scheduleTotals", () => {
  const plans = [
    { id: "plan1", project_id: "proj", title: "Build fee", currency: "USD", status: "active" },
    { id: "plan2", project_id: "proj", title: "Draft", currency: "USD", status: "draft" },
    { id: "plan3", project_id: "proj", title: "Hosting", currency: "TRY", status: "active" },
  ];
  const rows = [
    row("a", 1500, "2026-08-26", { status: "paid", fin_transaction_id: "t1" }),
    row("b", 2500, "2026-09-29", { status: "paid" }),
    row("c", 2500, "2026-10-15"),
    row("d", 1500, "2027-02-01"),
    row("e", 100, "2026-11-01", { status: "waived" }),
    row("f", 9999, "2026-01-01", { plan_id: "plan2" }),
    row("g", "750.25", "2027-01-05", { plan_id: "plan3" }),
  ];
  it("agreed, paid, owed and overdue per currency; draft plans and waived rows left out", () => {
    expect(scheduleTotals(plans, rows, "2026-12-18")).toEqual([
      { currency: "TRY", agreedMinor: 75025, paidMinor: 0, owedMinor: 75025, overdueMinor: 0, nextDue: { due_on: "2027-01-05", minor: 75025 }, notInBooks: 0 },
      { currency: "USD", agreedMinor: 800000, paidMinor: 400000, owedMinor: 400000, overdueMinor: 250000, nextDue: { due_on: "2026-10-15", minor: 250000 }, notInBooks: 1 },
    ]);
  });
  it("openPayments: unpaid rows of live plans, soonest first", () => {
    expect(openPayments(plans, rows, "2026-12-18").map((p) => [p.row.id, p.state])).toEqual([
      ["c", "overdue"],
      ["g", "upcoming"],
      ["d", "upcoming"],
    ]);
  });
});
