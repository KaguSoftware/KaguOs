/**
 * Cash forecast. Pure. Month 0 is the month containing `today` (only the part
 * from `today` onward counts for recurring rules); `months` months in total.
 * All values are TRY minor units.
 *
 * Inflows
 *  - open invoices (outstanding), placed in the month of their due date;
 *    already-overdue ones (and ones without a due date) land in month 0;
 *    those due after the horizon are dropped.
 *  - deals in open stages (lead, proposal, negotiation): each payment_schedule
 *    entry, or, with no schedule, amount_minor at expected_close_date. Dates
 *    before today land in month 0; no date / no amount = skipped.
 *  - recurring rules and pending rows with direction 'in' (every scenario, 100%).
 * Outflows
 *  - recurring rules and pending rows with direction 'out'.
 * A pending row is a charge that fell due but is not confirmed yet: its rule has
 * already moved on and no balance counts it. Past-dated ones land in month 0.
 *
 * Scenarios
 *  - expected: invoices 100%; deals x probability%; recurring 100%.
 *  - best:     invoices 100%; deals in proposal/negotiation at 100%, lead deals
 *              at probability%; recurring 100%.
 *  - worst:    invoices more than 60 days overdue (due_date < today - 60) are
 *              excluded; deals 0%; recurring 'in' 100%; outflows +10% buffer.
 * endCash = startingCashMinor + cumulative (in - out) per scenario.
 */
import { applyBp, convertMinor } from "./money";
import type { OpenInvoice } from "./aging";
import { addMonths, daysBetween, monthEnd, monthOf, monthStart } from "./readutil";
import { occurrencesBetween } from "./recurring";
import type { DealStage, FinDeal, FinRecurringRule, FinTransaction } from "./types";

export type Scenario = { best: number; expected: number; worst: number };
export type ForecastMonth = { month: string; inMinor: Scenario; outMinor: Scenario; endCash: Scenario };

export const OPEN_DEAL_STAGES: DealStage[] = ["lead", "proposal", "negotiation"];
export const WORST_OUTFLOW_BUFFER_BP = 11000;
export const WORST_OVERDUE_EXCLUDE_DAYS = 60;

type Inputs = {
  today: string;
  months: number;
  startingCashMinor: number;
  recurring: FinRecurringRule[];
  /** Ledger rows awaiting confirmation (status 'pending'). */
  pending?: FinTransaction[];
  openInvoices: OpenInvoice[];
  deals: FinDeal[];
  latestRates?: Record<string, string>;
};

function toTry(minor: number, currency: string | null, rates: Record<string, string>): number {
  if (!currency || currency === "TRY") return minor;
  const r = rates[currency];
  return r ? convertMinor(minor, r) : 0;
}

export function buildForecast(i: Inputs): ForecastMonth[] {
  const rates = i.latestRates ?? {};
  const n = Math.max(0, Math.floor(i.months));
  const first = monthOf(i.today);
  const months = Array.from({ length: n }, (_, k) => addMonths(first, k));
  const idxOf = new Map(months.map((m, k) => [m, k]));
  const zero = () => months.map(() => ({ best: 0, expected: 0, worst: 0 }));
  const inflow = zero();
  const outflow = zero();

  const slot = (date: string | null): number | null => {
    if (!date || date < i.today) return 0;
    return idxOf.get(monthOf(date)) ?? null;
  };
  const add = (arr: Scenario[], k: number, best: number, expected: number, worst: number) => {
    arr[k].best += best;
    arr[k].expected += expected;
    arr[k].worst += worst;
  };

  for (const inv of i.openInvoices) {
    const k = slot(inv.dueDate);
    if (k == null || n === 0) continue;
    const v = inv.outstandingTryMinor;
    const stale = inv.dueDate != null && daysBetween(inv.dueDate, i.today) > WORST_OVERDUE_EXCLUDE_DAYS;
    add(inflow, k, v, v, stale ? 0 : v);
  }

  for (const d of i.deals) {
    if (!OPEN_DEAL_STAGES.includes(d.stage) || n === 0) continue;
    const entries = d.payment_schedule.length > 0
      ? d.payment_schedule
      : d.amount_minor != null && d.expected_close_date
        ? [{ date: d.expected_close_date, amount_minor: d.amount_minor }]
        : [];
    const bestBp = d.stage === "lead" ? d.probability * 100 : 10000;
    for (const e of entries) {
      const k = slot(e.date);
      if (k == null) continue;
      const tryAmount = toTry(e.amount_minor, d.currency, rates);
      add(inflow, k, applyBp(tryAmount, bestBp), applyBp(tryAmount, d.probability * 100), 0);
    }
  }

  for (const rule of i.recurring) {
    if (!rule.active || n === 0) continue;
    const amount = toTry(rule.amount_minor, rule.currency, rates);
    for (let k = 0; k < n; k++) {
      const from = k === 0 ? i.today : monthStart(months[k]);
      const count = occurrencesBetween(rule, from, monthEnd(months[k])).length;
      if (count === 0) continue;
      const total = amount * count;
      if (rule.direction === "in") add(inflow, k, total, total, total);
      else add(outflow, k, total, total, applyBp(total, WORST_OUTFLOW_BUFFER_BP));
    }
  }

  for (const t of i.pending ?? []) {
    const k = slot(t.occurred_on);
    if (k == null || n === 0 || t.direction === "transfer") continue;
    const v = t.amount_try_minor ?? toTry(t.amount_minor, t.currency, rates);
    if (t.direction === "in") add(inflow, k, v, v, v);
    else add(outflow, k, v, v, applyBp(v, WORST_OUTFLOW_BUFFER_BP));
  }

  const cash: Scenario = { best: i.startingCashMinor, expected: i.startingCashMinor, worst: i.startingCashMinor };
  return months.map((month, k) => {
    cash.best += inflow[k].best - outflow[k].best;
    cash.expected += inflow[k].expected - outflow[k].expected;
    cash.worst += inflow[k].worst - outflow[k].worst;
    return { month, inMinor: inflow[k], outMinor: outflow[k], endCash: { ...cash } };
  });
}

