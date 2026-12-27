import { describe, expect, it } from "vitest";
import type { OpenInvoice } from "../aging";
import { buildForecast } from "../forecast";
import { addDays } from "../readutil";
import { deal, rule, tx } from "./readfixtures";

const TODAY = "2026-12-16";
const oi = (id: string, due: string | null, tryv: number): OpenInvoice => ({
  id, internalNumber: id, counterpartyId: null, clientName: null, issueDate: "2026-01-01",
  dueDate: due, currency: "TRY", outstandingMinor: tryv, outstandingTryMinor: tryv,
});

describe("buildForecast", () => {
  const f = buildForecast({
    today: TODAY,
    months: 3,
    startingCashMinor: 1000000,
    recurring: [
      rule({ id: "out", amount_minor: 100000, next_date: "2026-12-20" }),
      rule({ id: "in", direction: "in", amount_minor: 50000, next_date: "2026-12-10" }),
      rule({ id: "off", active: false, amount_minor: 999999 }),
    ],
    openInvoices: [
      oi("old", addDays(TODAY, -70), 200000), // >60 days overdue: dropped in worst
      oi("edge", addDays(TODAY, -60), 10000), // exactly 60: kept in worst
      oi("jan", "2027-01-15", 300000),
      oi("far", "2027-05-01", 777777), // beyond horizon
    ],
    deals: [
      deal({ id: "p", stage: "proposal", probability: 50, amount_minor: 400000, expected_close_date: "2027-01-20" }),
      deal({ id: "l", stage: "lead", probability: 20, amount_minor: 100000, expected_close_date: "2027-02-10" }),
      deal({ id: "n", stage: "negotiation", probability: 80, amount_minor: 1, payment_schedule: [{ date: "2026-12-31", amount_minor: 100000 }, { date: "2027-02-28", amount_minor: 100000 }] }),
      deal({ id: "w", stage: "won", probability: 100, amount_minor: 555555, expected_close_date: "2027-01-05" }),
    ],
  });

  it("lists months from today's month", () => {
    expect(f.map((m) => m.month)).toEqual(["2026-12", "2027-01", "2027-02"]);
  });
  it("month 0: overdue invoices land here, recurring in the past excluded", () => {
    expect(f[0].inMinor).toEqual({ best: 310000, expected: 290000, worst: 10000 });
    expect(f[0].outMinor).toEqual({ best: 100000, expected: 100000, worst: 110000 });
  });
  it("month 1: deal probability, recurring inflow", () => {
    expect(f[1].inMinor).toEqual({ best: 750000, expected: 550000, worst: 350000 });
    expect(f[1].outMinor).toEqual({ best: 100000, expected: 100000, worst: 110000 });
  });
  it("month 2: lead stays at probability in best", () => {
    expect(f[2].inMinor).toEqual({ best: 170000, expected: 150000, worst: 50000 });
  });
  it("endCash is a running balance per scenario", () => {
    expect(f[0].endCash).toEqual({ best: 1210000, expected: 1190000, worst: 900000 });
    expect(f[1].endCash).toEqual({ best: 1860000, expected: 1640000, worst: 1140000 });
    expect(f[2].endCash).toEqual({ best: 1930000, expected: 1690000, worst: 1080000 });
  });
  it("converts foreign deals with latest rates and skips unknown currencies", () => {
    const r = buildForecast({
      today: TODAY, months: 1, startingCashMinor: 0, recurring: [], openInvoices: [],
      latestRates: { USD: "30" },
      deals: [
        deal({ currency: "USD", stage: "negotiation", probability: 50, amount_minor: 1000, expected_close_date: "2026-12-20" }),
        deal({ id: "x", currency: "EUR", stage: "negotiation", probability: 50, amount_minor: 1000, expected_close_date: "2026-12-20" }),
      ],
    });
    expect(r[0].inMinor).toEqual({ best: 30000, expected: 15000, worst: 0 });
  });
  it("counts unconfirmed rows: late ones in month 0, later ones in their own month", () => {
    const r = buildForecast({
      today: TODAY, months: 2, startingCashMinor: 0, recurring: [], openInvoices: [], deals: [],
      pending: [
        tx("a", "2026-11-05", "out", "A1", 1000, { status: "pending" }),
        tx("b", "2027-01-05", "in", "A1", 500, { status: "pending" }),
        tx("c", "2026-12-05", "transfer", "A1", 9999, { status: "pending" }),
      ],
    });
    expect(r.map((m) => [m.inMinor.expected, m.outMinor.expected, m.endCash.expected])).toEqual([[0, 1000, -1000], [500, 0, -500]]);
  });
  it("zero months and past-dated deals", () => {
    expect(buildForecast({ today: TODAY, months: 0, startingCashMinor: 5, recurring: [], openInvoices: [], deals: [] })).toEqual([]);
    const r = buildForecast({
      today: TODAY, months: 1, startingCashMinor: 0, recurring: [], openInvoices: [],
      deals: [deal({ stage: "proposal", probability: 10, amount_minor: 1000, expected_close_date: "2026-01-01" })],
    });
    expect(r[0].inMinor).toEqual({ best: 1000, expected: 100, worst: 0 });
  });
});
