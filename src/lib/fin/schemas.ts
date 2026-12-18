import { z } from "zod";

/**
 * Finance v2 input schemas (PLAN §5c). Shared by server actions (UI forms) and
 * the MCP tools, so both reject exactly the same things.
 *
 * Money is an integer in MINOR units (kuruş / cents). Dates are `YYYY-MM-DD`.
 * Rates are decimal strings. Percentages are basis points (2000 = 20%).
 */

export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31 (YYYY-MM-DD).")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "Not a real calendar date.");

export const currencyCode = z
  .string()
  .regex(/^[A-Z]{3}$/, "Use a 3-letter uppercase currency code, e.g. TRY, USD, EUR.");

export const uuid = z.string().uuid();

/** Positive safe integer, minor units. */
export const amountMinor = z
  .number()
  .int("Amounts are integers in minor units (kuruş / cents).")
  .positive("Amount must be greater than zero.")
  .max(Number.MAX_SAFE_INTEGER);

export const basisPoints = z.number().int().min(0).max(10000);

/** Decimal rate as a string, e.g. "34.123456" (TRY per 1 unit of the foreign currency). */
export const rateString = z
  .string()
  .trim()
  .regex(/^\d+(\.\d{1,6})?$/, "Rate must be a positive decimal with at most 6 decimals, e.g. 34.1234.")
  .refine((v) => Number(v) > 0, "Rate must be greater than zero.");

export const recordTransactionSchema = z.object({
  occurred_on: dateString,
  direction: z.enum(["in", "out", "transfer"]),
  account_id: uuid.nullish(),
  counter_account_id: uuid.nullish(),
  amount_minor: amountMinor,
  currency: currencyCode,
  fx_rate_override: rateString.nullish(),
  fx_override_reason: z.string().trim().min(1).max(500).nullish(),
  category_id: uuid.nullish(),
  counterparty_id: uuid.nullish(),
  fin_project_id: uuid.nullish(),
  kdv_bp: basisPoints.nullish(),
  amount_includes_kdv: z.boolean().default(true),
  description: z.string().trim().max(1000).nullish(),
  attachment_path: z.string().max(500).nullish(),
  status: z.enum(["posted", "pending"]).default("posted"),
  import_hash: z.string().max(200).nullish(),
  receipt_number: z.string().trim().max(200).nullish(),
  invoice_number: z.string().trim().max(200).nullish(),
  payment_method: z.string().trim().max(200).nullish(),
  notes: z.string().trim().max(1000).nullish(),
});
export type RecordTransactionInput = z.input<typeof recordTransactionSchema>;
export type RecordTransactionParsed = z.output<typeof recordTransactionSchema>;

export const reverseTransactionSchema = z.object({
  transaction_id: uuid,
  reason: z.string().trim().min(1, "A reason is required.").max(500),
  occurred_on: dateString.optional(),
});
export type ReverseTransactionInput = z.infer<typeof reverseTransactionSchema>;

export const voidTransactionSchema = z.object({
  transaction_id: uuid,
  reason: z.string().trim().max(500).optional(),
});
export type VoidTransactionInput = z.infer<typeof voidTransactionSchema>;

export const confirmRecurringSchema = z.object({
  transaction_id: uuid,
  amount_minor: amountMinor.optional(),
  occurred_on: dateString.optional(),
});
export type ConfirmRecurringInput = z.infer<typeof confirmRecurringSchema>;

export const recordInvoiceSchema = z.object({
  internal_number: z.string().trim().min(1).max(60).optional(),
  official_number: z.string().trim().max(60).nullish(),
  counterparty_id: uuid.nullish(),
  fin_project_id: uuid.nullish(),
  issue_date: dateString,
  due_date: dateString.nullish(),
  currency: currencyCode,
  net_minor: amountMinor,
  kdv_bp: basisPoints.nullish(),
  fx_rate_override: rateString.nullish(),
  fx_override_reason: z.string().trim().min(1).max(500).nullish(),
  status: z.enum(["draft", "sent"]).default("draft"),
  notes: z.string().trim().max(2000).nullish(),
  milestone_ids: z.array(uuid).max(50).optional(),
});
export type RecordInvoiceInput = z.input<typeof recordInvoiceSchema>;

export const recordInvoicePaymentSchema = z
  .object({
    transaction_id: uuid.optional(),
    new_transaction: recordTransactionSchema.optional(),
    allocations: z
      .array(z.object({ invoice_id: uuid, amount_minor: amountMinor }))
      .min(1, "At least one allocation is required.")
      .max(50),
  })
  .refine((v) => Boolean(v.transaction_id) !== Boolean(v.new_transaction), {
    message: "Give exactly one of transaction_id or new_transaction.",
  });
export type RecordInvoicePaymentInput = z.input<typeof recordInvoicePaymentSchema>;

export const paymentScheduleSchema = z
  .array(z.object({ date: dateString, amount_minor: amountMinor }))
  .max(60);

export const createDealSchema = z
  .object({
    counterparty_id: uuid.nullish(),
    counterparty_name: z.string().trim().min(1).max(200).optional(),
    title: z.string().trim().min(1).max(200),
    amount_minor: amountMinor.optional(),
    currency: currencyCode.optional(),
    probability: z.number().int().min(0).max(100),
    expected_close_date: dateString.nullish(),
    payment_schedule: paymentScheduleSchema.optional(),
    stage: z.enum(["lead", "proposal", "negotiation", "won", "lost"]).default("lead"),
    notes: z.string().trim().max(2000).nullish(),
  });
export type CreateDealInput = z.input<typeof createDealSchema>;

export const updateDealStageSchema = z.object({
  deal_id: uuid,
  stage: z.enum(["lead", "proposal", "negotiation", "won", "lost"]),
  convert_to_project: z.boolean().optional(),
});
export type UpdateDealStageInput = z.infer<typeof updateDealStageSchema>;

export const addRecurringRuleSchema = z.object({
  description: z.string().trim().min(1).max(300),
  direction: z.enum(["in", "out"]),
  amount_minor: amountMinor,
  currency: currencyCode,
  interval: z.enum(["monthly", "yearly", "custom"]),
  interval_months: z.number().int().min(1).max(120).optional(),
  anchor_day: z.number().int().min(1).max(31).optional(),
  next_date: dateString,
  end_date: dateString.nullish(),
  category_id: uuid.nullish(),
  account_id: uuid.nullish(),
  counterparty_id: uuid.nullish(),
  fin_project_id: uuid.nullish(),
  kdv_bp: basisPoints.nullish(),
  notes: z.string().trim().max(1000).nullish(),
});
export type AddRecurringRuleInput = z.input<typeof addRecurringRuleSchema>;

/** Change a rule from now on. Only the fields given change; `null` clears an optional field. */
export const updateRecurringRuleSchema = z
  .object({
    rule_id: uuid,
    description: z.string().trim().min(1).max(300).optional(),
    amount_minor: amountMinor.optional(),
    currency: currencyCode.optional(),
    interval: z.enum(["monthly", "yearly", "custom"]).optional(),
    interval_months: z.number().int().min(1).max(120).optional(),
    anchor_day: z.number().int().min(1).max(31).nullish(),
    next_date: dateString.optional(),
    end_date: dateString.nullish(),
    category_id: uuid.nullish(),
    account_id: uuid.nullish(),
    counterparty_id: uuid.nullish(),
    fin_project_id: uuid.nullish(),
    kdv_bp: basisPoints.nullish(),
    notes: z.string().trim().max(1000).nullish(),
    reason: z.string().trim().min(1, "A reason is required.").max(500),
  })
  .strict();
export type UpdateRecurringRuleInput = z.input<typeof updateRecurringRuleSchema>;

export const endRecurringRuleSchema = z
  .object({
    rule_id: uuid,
    end_date: dateString,
    reason: z.string().trim().min(1, "A reason is required.").max(500),
  })
  .strict();
export type EndRecurringRuleInput = z.input<typeof endRecurringRuleSchema>;
