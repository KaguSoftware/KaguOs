import { describe, expect, it } from "vitest";
import {
  addRecurringRuleSchema,
  createDealSchema,
  recordInvoicePaymentSchema,
  recordInvoiceSchema,
  recordTransactionSchema,
  reverseTransactionSchema,
} from "../schemas";

const id = "7f1c2f0e-3b9a-4c1d-8e2f-1a2b3c4d5e6f";
const base = { occurred_on: "2026-12-01", direction: "out", amount_minor: 1000, currency: "TRY" };

describe("recordTransactionSchema", () => {
  it("accepts a minimal row and applies defaults", () => {
    const r = recordTransactionSchema.parse(base);
    expect(r.status).toBe("posted");
    expect(r.amount_includes_kdv).toBe(true);
  });
  it("rejects floats, zero and negatives (money is integer minor units)", () => {
    expect(recordTransactionSchema.safeParse({ ...base, amount_minor: 10.5 }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, amount_minor: 0 }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, amount_minor: -5 }).success).toBe(false);
  });
  it("validates dates, currency and ids", () => {
    expect(recordTransactionSchema.safeParse({ ...base, occurred_on: "01.12.2026" }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, occurred_on: "2026-02-31" }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, currency: "try" }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, account_id: "nope" }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, account_id: id }).success).toBe(true);
  });
  it("bounds basis points to 0..10000 and rates to positive decimals", () => {
    expect(recordTransactionSchema.safeParse({ ...base, kdv_bp: 2000 }).success).toBe(true);
    expect(recordTransactionSchema.safeParse({ ...base, kdv_bp: 10001 }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, kdv_bp: 20.5 }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, fx_rate_override: "34.5" }).success).toBe(true);
    expect(recordTransactionSchema.safeParse({ ...base, fx_rate_override: "-1" }).success).toBe(false);
    expect(recordTransactionSchema.safeParse({ ...base, fx_rate_override: "0" }).success).toBe(false);
  });
});

describe("other schemas", () => {
  it("reverse needs a reason", () => {
    expect(reverseTransactionSchema.safeParse({ transaction_id: id }).success).toBe(false);
    expect(reverseTransactionSchema.safeParse({ transaction_id: id, reason: "  " }).success).toBe(false);
    expect(reverseTransactionSchema.safeParse({ transaction_id: id, reason: "typo" }).success).toBe(true);
  });
  it("invoice payment needs exactly one of transaction_id / new_transaction", () => {
    const allocations = [{ invoice_id: id, amount_minor: 5 }];
    expect(recordInvoicePaymentSchema.safeParse({ allocations }).success).toBe(false);
    expect(recordInvoicePaymentSchema.safeParse({ allocations, transaction_id: id }).success).toBe(true);
    expect(
      recordInvoicePaymentSchema.safeParse({ allocations, transaction_id: id, new_transaction: { ...base, direction: "in" } }).success
    ).toBe(false);
    expect(recordInvoicePaymentSchema.safeParse({ allocations: [], transaction_id: id }).success).toBe(false);
  });
  it("invoice defaults to draft", () => {
    expect(recordInvoiceSchema.parse({ issue_date: "2026-12-01", currency: "USD", net_minor: 100 }).status).toBe("draft");
  });
  it("deal probability is 0..100", () => {
    expect(createDealSchema.safeParse({ title: "x", probability: 101 }).success).toBe(false);
    expect(createDealSchema.parse({ title: "x", probability: 50 }).stage).toBe("lead");
  });
  it("recurring rule", () => {
    const ok = { description: "Vercel", direction: "out", amount_minor: 2000, currency: "USD", interval: "monthly", next_date: "2026-12-20" };
    expect(addRecurringRuleSchema.safeParse(ok).success).toBe(true);
    expect(addRecurringRuleSchema.safeParse({ ...ok, anchor_day: 32 }).success).toBe(false);
  });
});
