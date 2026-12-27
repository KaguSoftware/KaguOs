import { describe, expect, it } from "vitest";
import { continuedPaymentDate, MAX_PAYMENTS, paymentCount } from "@/lib/payments";

describe("continuedPaymentDate", () => {
  it("goes back to the plan's day after a short month", () => {
    const next = [1, 2, 3].map((n) =>
      continuedPaymentDate("2026-10-31", "2027-02-28", "monthly", n)
    );
    expect(next).toEqual(["2027-03-31", "2027-04-30", "2027-05-31"]);
  });

  it("follows a last payment that was moved by hand", () => {
    expect(continuedPaymentDate("2026-10-31", "2027-02-14", "monthly", 1)).toBe("2027-03-14");
  });

  it("steps weeks from the last payment", () => {
    expect(continuedPaymentDate("2026-10-31", "2027-02-28", "weekly", 1)).toBe("2027-03-07");
  });
});

describe("paymentCount", () => {
  const base = {
    startsOn: "2026-01-01",
    endsOn: null,
    cadence: "monthly",
    kind: "installments",
  } as const;

  it("takes a typed count first, capped", () => {
    expect(paymentCount({ ...base, count: "3", endsOn: "2026-12-01" })).toBe(3);
    expect(paymentCount({ ...base, count: "900" })).toBe(MAX_PAYMENTS);
  });

  it("falls back to the end date, then to the kind of plan", () => {
    expect(paymentCount({ ...base, count: "", endsOn: "2026-12-01" })).toBe(12);
    expect(paymentCount({ ...base, count: "", kind: "recurring" })).toBe(12);
    expect(paymentCount({ ...base, count: null })).toBe(1);
  });
});
