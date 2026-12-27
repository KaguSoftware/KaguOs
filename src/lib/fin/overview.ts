/**
 * Dashboard overview read model. Pure. Semantics: PLAN §5a / §5b.
 * Estimates only; not tax advice.
 *
 * Notes
 *  - thisMonth and burn are cash-flavoured: gross (KDV included) TRY amounts of
 *    posted P&L rows, reversals netted (see classifyPosted).
 *  - avgBurn = mean of the expense totals of the last 3 COMPLETE months
 *    (months with no rows count as 0).
 *  - undeclaredKdv = KDV on income since settings.kdv_declared_through (all if
 *    null) minus KDV on expenses in the same window (input KDV), floored at 0.
 *  - next30 = active recurring occurrences in [today, today+30], open invoices
 *    due in [today, today+30], and every pending (unconfirmed) row dated up to
 *    today+30, late ones included: once a charge falls due its rule has moved on
 *    and the pending row is the only trace of it. Overdue invoices are in
 *    overdueTryMinor and not repeated here.
 */
import { agingBucket, openInvoices } from "./aging";
import { averageBurn, runwayMonths } from "./metrics";
import { convertMinor } from "./money";
import {
  accountBalances,
  addDays,
  addMonths,
  classifyPosted,
  daysInMonth,
  monthOf,
  monthTotals,
  txTry,
  type AccountBalance,
} from "./readutil";
import { occurrencesBetween } from "./recurring";
import type {
  FinAccount,
  FinCategory,
  FinInvoice,
  FinInvoicePayment,
  FinRecurringRule,
  FinSettings,
  FinTaxReserveEntry,
  FinTransaction,
} from "./types";

export type Next30Item = {
  date: string;
  label: string;
  direction: "in" | "out";
  amountMinor: number;
  currency: string;
  amountTryMinor: number;
  kind: "recurring" | "invoice" | "pending";
};
export type Reminder = { key: "kdv" | "gecici" | "income_tax"; label: string; due: string };

export type Overview = {
  bankTryMinor: number;
  accounts: { id: string; name: string; currency: string; balanceMinor: number; balanceTryMinor: number }[];
  reserveTryMinor: number;
  undeclaredKdvTryMinor: number;
  availableCashTryMinor: number;
  receivablesTryMinor: number;
  overdueTryMinor: number;
  thisMonth: { inTryMinor: number; outTryMinor: number; profitTryMinor: number };
  avgBurnTryMinor: number;
  runwayMonths: number | null;
  next30: Next30Item[];
  reminders: Reminder[];
};

export type OverviewInput = {
  today: string;
  /** Set for a past date: opening balances dated later are ignored. Pass rows already cut by rowsAsOf. */
  asOf?: string;
  settings: FinSettings;
  accounts: FinAccount[];
  transactions: FinTransaction[];
  /** Required (not in the PLAN sketch): income vs expense classification needs the categories. */
  categories: FinCategory[];
  reserve: FinTaxReserveEntry[];
  invoices: FinInvoice[];
  payments: FinInvoicePayment[];
  recurring: FinRecurringRule[];
  latestRates: Record<string, string>;
  /** counterparty id -> name, for invoice labels. */
  counterpartyNames?: Record<string, string>;
};

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** Next date >= today that falls on `day` (clamped) in a month accepted by `monthOk`. */
function nextMonthlyDate(today: string, day: number, monthOk: (m: number) => boolean): string {
  let month = monthOf(today);
  for (let guard = 0; guard < 24; guard++) {
    const m = Number(month.slice(5, 7));
    if (monthOk(m)) {
      const d = `${month}-${pad(Math.min(Math.max(1, day), daysInMonth(month)))}`;
      if (d >= today) return d;
    }
    month = addMonths(month, 1);
  }
  return today;
}

export function buildReminders(today: string, settings: FinSettings): Reminder[] {
  const r = settings.reminders;
  const out: Reminder[] = [];
  if (r.kdv.enabled) {
    out.push({ key: "kdv", label: "Monthly KDV declaration (reminder)", due: nextMonthlyDate(today, r.kdv.day, () => true) });
  }
  if (r.gecici.enabled) {
    out.push({
      key: "gecici",
      label: "Quarterly provisional tax (gecici vergi) (reminder)",
      due: nextMonthlyDate(today, r.gecici.day, (m) => m === 2 || m === 5 || m === 8 || m === 11),
    });
  }
  if (r.income_tax.enabled) {
    out.push({
      key: "income_tax",
      label: "Annual income tax (reminder)",
      due: nextMonthlyDate(today, r.income_tax.day, (m) => m === r.income_tax.month),
    });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

function rateTry(minor: number, currency: string, rates: Record<string, string>): number {
  if (currency === "TRY") return minor;
  const r = rates[currency];
  return r ? convertMinor(minor, r) : 0;
}

/**
 * Receivables as they stood at the end of `asOf`. A payment counts from its
 * transaction's date. An invoice since paid reads as sent again when a payment
 * came later; one marked paid without a later payment stays paid.
 */
export function receivablesAsOf(
  invoices: FinInvoice[],
  payments: FinInvoicePayment[],
  transactions: FinTransaction[],
  asOf: string,
): { invoices: FinInvoice[]; payments: FinInvoicePayment[] } {
  const later = new Set(transactions.filter((t) => t.occurred_on > asOf).map((t) => t.id));
  const reopened = new Set(payments.filter((p) => later.has(p.transaction_id)).map((p) => p.invoice_id));
  return {
    invoices: invoices
      .filter((v) => v.issue_date <= asOf)
      .map((v) => (v.status === "paid" && reopened.has(v.id) ? { ...v, status: "sent" as const } : v)),
    payments: payments.filter((p) => !later.has(p.transaction_id)),
  };
}

/** The dated rows as they stood at the end of `asOf`. Pending rows stay: they count in no balance. */
export function rowsAsOf(
  i: Pick<OverviewInput, "transactions" | "reserve" | "invoices" | "payments">,
  asOf: string,
): Pick<OverviewInput, "transactions" | "reserve" | "invoices" | "payments"> {
  return {
    ...receivablesAsOf(i.invoices, i.payments, i.transactions, asOf),
    transactions: i.transactions.filter((t) => t.status === "pending" || t.occurred_on <= asOf),
    reserve: i.reserve.filter((e) => e.entry_date <= asOf),
  };
}

export function computeOverview(i: OverviewInput): Overview {
  const { today, settings } = i;
  const categories = i.categories;
  const balances: AccountBalance[] = accountBalances(i.accounts, i.transactions, i.latestRates, i.asOf);
  const bankTry = balances.reduce((s, a) => s + a.balanceTryMinor, 0);
  const reserveTry = i.reserve.filter((e) => e.status === "posted").reduce((s, e) => s + e.amount_minor, 0);

  const classified = classifyPosted(i.transactions, categories);

  // Undeclared KDV (estimate).
  const declared = settings.kdv_declared_through;
  let kdvOut = 0;
  let kdvIn = 0;
  for (const c of classified) {
    if (declared && c.tx.occurred_on <= declared) continue;
    const kdv = c.tx.kdv_minor ?? 0;
    if (kdv === 0) continue;
    const v = c.sign * txTry(c.tx, kdv);
    if (c.kind === "income") kdvOut += v;
    else kdvIn += v;
  }
  const undeclaredKdv = Math.max(0, kdvOut - kdvIn);

  const available = bankTry - reserveTry - undeclaredKdv;

  // Receivables.
  const open = openInvoices(i.invoices, i.payments, i.latestRates, i.counterpartyNames ?? {});
  const receivables = open.reduce((s, o) => s + o.outstandingTryMinor, 0);
  const overdue = open
    .filter((o) => agingBucket(o.dueDate, today) !== "current")
    .reduce((s, o) => s + o.outstandingTryMinor, 0);

  // This month + burn.
  const incomeByMonth = monthTotals(classified, "income");
  const expenseByMonth = monthTotals(classified, "expense");
  const thisM = monthOf(today);
  const inThis = incomeByMonth.get(thisM) ?? 0;
  const outThis = expenseByMonth.get(thisM) ?? 0;
  const burns = [1, 2, 3].map((k) => expenseByMonth.get(addMonths(thisM, -k)) ?? 0);
  const avgBurn = averageBurn(burns);

  // Next 30 days.
  const horizon = addDays(today, 30);
  const next30: Next30Item[] = [];
  for (const rule of i.recurring) {
    if (!rule.active) continue;
    for (const date of occurrencesBetween(rule, today, horizon)) {
      next30.push({
        date,
        label: rule.description,
        direction: rule.direction,
        amountMinor: rule.amount_minor,
        currency: rule.currency,
        amountTryMinor: rateTry(rule.amount_minor, rule.currency, i.latestRates),
        kind: "recurring",
      });
    }
  }
  for (const t of i.transactions) {
    if (t.status !== "pending" || t.direction === "transfer" || t.occurred_on > horizon) continue;
    next30.push({
      date: t.occurred_on,
      label: t.description ?? "Pending entry",
      direction: t.direction,
      amountMinor: t.amount_minor,
      currency: t.currency,
      amountTryMinor: t.amount_try_minor ?? rateTry(t.amount_minor, t.currency, i.latestRates),
      kind: "pending",
    });
  }
  for (const o of open) {
    if (!o.dueDate || o.dueDate < today || o.dueDate > horizon) continue;
    next30.push({
      date: o.dueDate,
      label: `Invoice ${o.internalNumber}${o.clientName ? ` - ${o.clientName}` : ""}`,
      direction: "in",
      amountMinor: o.outstandingMinor,
      currency: o.currency,
      amountTryMinor: o.outstandingTryMinor,
      kind: "invoice",
    });
  }
  next30.sort((a, b) => a.date.localeCompare(b.date) || a.label.localeCompare(b.label));

  return {
    bankTryMinor: bankTry,
    accounts: balances,
    reserveTryMinor: reserveTry,
    undeclaredKdvTryMinor: undeclaredKdv,
    availableCashTryMinor: available,
    receivablesTryMinor: receivables,
    overdueTryMinor: overdue,
    thisMonth: { inTryMinor: inThis, outTryMinor: outThis, profitTryMinor: inThis - outThis },
    avgBurnTryMinor: avgBurn,
    runwayMonths: runwayMonths(available, burns),
    next30,
    reminders: buildReminders(today, settings),
  };
}
