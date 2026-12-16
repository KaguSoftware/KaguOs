import { describe, expect, it } from "vitest";
import { agingBucket, buildAging, creditSalesTry, dso, invoiceTry, openInvoices, type OpenInvoice } from "../aging";
import { addDays } from "../readutil";
import { invoice, payment } from "./readfixtures";

const TODAY = "2026-12-16";

describe("agingBucket boundaries", () => {
  it("no due date or not yet due is current", () => {
    expect(agingBucket(null, TODAY)).toBe("current");
    expect(agingBucket("2027-01-01", TODAY)).toBe("current");
    expect(agingBucket(TODAY, TODAY)).toBe("current"); // day 0
  });
  it.each([
    [1, "d1_30"],
    [30, "d1_30"],
    [31, "d31_60"],
    [60, "d31_60"],
    [61, "d61_90"],
    [90, "d61_90"],
    [91, "d90_plus"],
    [400, "d90_plus"],
  ])("%i days overdue -> %s", (days, bucket) => {
    expect(agingBucket(addDays(TODAY, -days), TODAY)).toBe(bucket);
  });
  it("literal dates", () => {
    expect(agingBucket("2026-12-15", TODAY)).toBe("d1_30");
    expect(agingBucket("2026-09-17", TODAY)).toBe("d61_90"); // 90 days
    expect(agingBucket("2026-09-16", TODAY)).toBe("d90_plus"); // 91 days
  });
});

describe("openInvoices", () => {
  it("subtracts only active allocations and drops paid/draft/void", () => {
    const invs = [
      invoice("a", 100000),
      invoice("b", 20000, { currency: "USD", fx_rate: "30.5", status: "partially_paid" }),
      invoice("c", 5000, { status: "paid" }),
      invoice("d", 5000, { status: "draft" }),
      invoice("e", 7000, { status: "void" }),
      invoice("f", 8000), // fully allocated
    ];
    const pays = [payment("a", 40000), payment("a", 10000, { status: "void" }), payment("b", 5000), payment("f", 8000)];
    const open = openInvoices(invs, pays, {}, {});
    expect(open.map((o) => o.id)).toEqual(["a", "b"]);
    expect(open[0].outstandingMinor).toBe(60000);
    expect(open[0].outstandingTryMinor).toBe(60000);
    expect(open[1].outstandingMinor).toBe(15000);
    expect(open[1].outstandingTryMinor).toBe(457500); // 15000 x 30.5
  });
  it("invoiceTry falls back to gross_try ratio, then latest rate, then 0", () => {
    const base = invoice("x", 10000, { currency: "USD", gross_try_minor: 300000 });
    expect(invoiceTry(base, 5000)).toBe(150000);
    expect(invoiceTry({ ...base, gross_try_minor: null }, 5000, { USD: "31" })).toBe(155000);
    expect(invoiceTry({ ...base, gross_try_minor: null }, 5000)).toBe(0);
  });
});

describe("buildAging", () => {
  const mk = (id: string, cp: string | null, name: string | null, due: string | null, out: number, tryv: number): OpenInvoice => ({
    id, internalNumber: `INV-${id}`, counterpartyId: cp, clientName: name, issueDate: "2026-01-01",
    dueDate: due, currency: "TRY", outstandingMinor: out, outstandingTryMinor: tryv,
  });
  it("buckets in TRY and groups by client, largest first", () => {
    const r = buildAging(
      [
        mk("A", "c1", "Acme", "2026-12-20", 100000, 100000),
        mk("B", "c1", "Acme", "2026-12-10", 50000, 50000),
        mk("C", "c2", "Beta", "2026-09-16", 1000, 30000),
        mk("D", null, null, null, 7000, 7000),
        mk("Z", "c3", "Zero", "2026-01-01", 0, 0),
      ],
      TODAY,
    );
    expect(r.buckets).toEqual({ current: 107000, d1_30: 50000, d31_60: 0, d61_90: 0, d90_plus: 30000 });
    expect(r.totalTryMinor).toBe(187000);
    expect(r.byClient.map((c) => [c.name, c.totalTryMinor])).toEqual([["Acme", 150000], ["Beta", 30000], [null, 7000]]);
    expect(r.byClient[0].buckets.d1_30).toBe(50000);
    expect(r.byClient[0].invoices.map((i) => i.id)).toEqual(["B", "A"]);
  });
  it("empty", () => {
    expect(buildAging([], TODAY).totalTryMinor).toBe(0);
  });
});

describe("dso and credit sales", () => {
  it("receivables / sales x days", () => {
    expect(dso({ receivablesTryMinor: 300000, creditSalesTryMinor: 900000, days: 90 })).toBe(30);
    expect(dso({ receivablesTryMinor: 250000, creditSalesTryMinor: 700000, days: 90 })).toBe(32.1);
  });
  it("null when no sales", () => {
    expect(dso({ receivablesTryMinor: 1000, creditSalesTryMinor: 0, days: 90 })).toBeNull();
  });
  it("creditSalesTry uses the (today-90, today] window and skips draft/void", () => {
    const invs = [
      invoice("in1", 1000, { issue_date: "2026-12-16" }),
      invoice("in2", 2000, { issue_date: addDays(TODAY, -89) }),
      invoice("out1", 4000, { issue_date: addDays(TODAY, -90) }), // excluded boundary
      invoice("d", 8000, { status: "draft" }),
      invoice("v", 16000, { status: "void" }),
      invoice("usd", 100, { currency: "USD", fx_rate: "30", status: "paid" }),
    ];
    expect(creditSalesTry(invs, TODAY)).toBe(1000 + 2000 + 3000);
  });
});
