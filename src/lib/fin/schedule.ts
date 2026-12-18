/**
 * The client payment list (0096). The portal's payment schedule
 * (project_payment_installments) is the one list of what each client agreed
 * to pay and when; Finance reads the same rows. Pure: today is passed in.
 *
 * Amounts on a schedule are decimal major units in the plan's currency; here
 * they become integer minor units, and totals are kept per currency (a plan
 * is never converted).
 */

export type ScheduleRow = {
  id: string;
  plan_id: string;
  project_id: string;
  seq: number;
  label: string | null;
  amount: number | string;
  due_on: string;
  status: "scheduled" | "invoiced" | "paid" | "waived";
  paid_on: string | null;
  fin_transaction_id?: string | null;
};

export type SchedulePlan = { id: string; project_id: string; title: string; currency: string; status: string };

export type ScheduleState = "paid" | "waived" | "overdue" | "due_soon" | "upcoming";

/** Days ahead that count as "due soon". */
export const DUE_SOON_DAYS = 14;

/** "1500.5" / 1500.5 -> 150050. Two decimals, rounded half away from zero. */
export function toMinor(amount: number | string): number {
  const s = String(amount).trim();
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new RangeError(`Not an amount: ${s}`);
  const frac = (m[3] ?? "").padEnd(3, "0");
  let minor = Number(m[2]) * 100 + Number(frac.slice(0, 2));
  if (Number(frac[2]) >= 5) minor += 1;
  return m[1] ? -minor : minor;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function installmentState(row: Pick<ScheduleRow, "status" | "due_on">, today: string): ScheduleState {
  if (row.status === "paid") return "paid";
  if (row.status === "waived") return "waived";
  if (row.due_on < today) return "overdue";
  if (row.due_on <= addDays(today, DUE_SOON_DAYS)) return "due_soon";
  return "upcoming";
}

/** Marked paid in the portal but never recorded in the books. */
export function paidNotInBooks(row: Pick<ScheduleRow, "status" | "fin_transaction_id">): boolean {
  return row.status === "paid" && !row.fin_transaction_id;
}

export type CurrencyTotals = {
  currency: string;
  agreedMinor: number;
  paidMinor: number;
  owedMinor: number;
  overdueMinor: number;
  nextDue: { due_on: string; minor: number } | null;
  notInBooks: number;
};

/**
 * Totals per currency over the given plans' payments. Waived payments are not
 * owed and not agreed; cancelled and draft plans are left out.
 */
export function scheduleTotals(plans: SchedulePlan[], rows: ScheduleRow[], today: string): CurrencyTotals[] {
  const planById = new Map(plans.filter((p) => p.status === "active" || p.status === "completed").map((p) => [p.id, p]));
  const out = new Map<string, CurrencyTotals>();
  for (const r of rows) {
    const plan = planById.get(r.plan_id);
    if (!plan) continue;
    const t =
      out.get(plan.currency) ??
      { currency: plan.currency, agreedMinor: 0, paidMinor: 0, owedMinor: 0, overdueMinor: 0, nextDue: null, notInBooks: 0 };
    const minor = toMinor(r.amount);
    const state = installmentState(r, today);
    if (state !== "waived") t.agreedMinor += minor;
    if (state === "paid") {
      t.paidMinor += minor;
      if (paidNotInBooks(r)) t.notInBooks += 1;
    } else if (state !== "waived") {
      t.owedMinor += minor;
      if (state === "overdue") t.overdueMinor += minor;
      if (!t.nextDue || r.due_on < t.nextDue.due_on) t.nextDue = { due_on: r.due_on, minor };
    }
    out.set(plan.currency, t);
  }
  return [...out.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

/** Unpaid payments (not paid, not waived) of active plans, soonest first. */
export function openPayments(plans: SchedulePlan[], rows: ScheduleRow[], today: string) {
  const planById = new Map(plans.filter((p) => p.status === "active" || p.status === "completed").map((p) => [p.id, p]));
  return rows
    .filter((r) => planById.has(r.plan_id) && r.status !== "paid" && r.status !== "waived")
    .map((r) => {
      const plan = planById.get(r.plan_id)!;
      return { row: r, plan, minor: toMinor(r.amount), state: installmentState(r, today) };
    })
    .sort((a, b) => a.row.due_on.localeCompare(b.row.due_on) || a.row.seq - b.row.seq);
}
