/**
 * Shared helpers for the read models (aging, metrics, forecast, overview, reports).
 * Pure, no I/O. Dates are "YYYY-MM-DD" strings, months "YYYY-MM".
 * Ledger semantics: docs/finance-v2/PLAN.md §5a.
 */
import { convertMinor, rateToMicro, roundDiv } from "./money";
import type { FinAccount, FinCategory, FinTransaction } from "./types";

// ---------- dates (UTC, no timezone drift) ----------

function parse(d: string): number {
  const [y, m, day] = d.split("-").map(Number);
  return Date.UTC(y, m - 1, day);
}
function fmt(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}
const DAY = 86_400_000;

/** Whole days from `a` to `b` (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parse(b) - parse(a)) / DAY);
}
export function addDays(d: string, n: number): string {
  return fmt(parse(d) + n * DAY);
}
export function monthOf(d: string): string {
  return d.slice(0, 7);
}
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const idx = y * 12 + (m - 1) + n;
  const ny = Math.floor(idx / 12);
  return `${ny}-${String((idx % 12) + 1).padStart(2, "0")}`;
}
export function daysInMonth(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
export function monthStart(month: string): string {
  return `${month}-01`;
}
export function monthEnd(month: string): string {
  return `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
}
/** Inclusive list of months from..to. */
export function monthRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonths(m, 1)) out.push(m);
  return out;
}

// ---------- money conversions ----------

/** TRY minor -> minor units of a foreign currency at `rate` (TRY per 1 unit). */
export function tryToMinor(tryMinor: number, rate: string): number {
  const den = rateToMicro(rate);
  if (den <= BigInt(0)) return 0;
  return Number(roundDiv(BigInt(tryMinor) * BigInt(1000000), den));
}

/**
 * TRY value of (part of) a transaction. `base` is the minor amount in the
 * transaction's own currency (amount, net or kdv); it is scaled by the row's
 * own TRY/amount ratio so the row's stored rate is respected.
 */
export function txTry(tx: FinTransaction, base: number = tx.amount_minor): number {
  if (tx.currency === "TRY") return base;
  if (tx.amount_try_minor != null) {
    if (base === tx.amount_minor) return tx.amount_try_minor;
    if (tx.amount_minor === 0) return 0;
    return Number(roundDiv(BigInt(base) * BigInt(tx.amount_try_minor), BigInt(tx.amount_minor)));
  }
  return tx.fx_rate ? convertMinor(base, tx.fx_rate) : 0;
}

// ---------- ledger classification (§5a) ----------

export type PnlKind = "income" | "expense";
export type Classified = {
  tx: FinTransaction;
  kind: PnlKind;
  /** +1 adds to the kind total, -1 subtracts (reversals, refunds). */
  sign: 1 | -1;
  /** Category id, or "uncategorized". */
  categoryId: string;
};

/**
 * Posted, non-transfer, non-equity rows with their P&L sign.
 * income category: in +, out -; expense category: out +, in -.
 * No category: in = income, out = expense; an uncategorised reversal inherits
 * the classification of the row it reverses (opposite sign).
 */
export function classifyPosted(
  transactions: FinTransaction[],
  categories: FinCategory[],
): Classified[] {
  const catById = new Map(categories.map((c) => [c.id, c]));
  const txById = new Map(transactions.map((t) => [t.id, t]));
  const out: Classified[] = [];
  for (const tx of transactions) {
    if (tx.status !== "posted" || tx.direction === "transfer") continue;
    const cat = tx.category_id ? catById.get(tx.category_id) : undefined;
    if (cat) {
      if (cat.kind === "income") {
        out.push({ tx, kind: "income", sign: tx.direction === "in" ? 1 : -1, categoryId: cat.id });
      } else if (cat.kind === "expense") {
        out.push({ tx, kind: "expense", sign: tx.direction === "out" ? 1 : -1, categoryId: cat.id });
      }
      continue; // transfer / equity: never P&L
    }
    const orig = tx.reverses_id ? txById.get(tx.reverses_id) : undefined;
    if (orig && !orig.category_id) {
      const kind: PnlKind = orig.direction === "in" ? "income" : "expense";
      out.push({ tx, kind, sign: -1, categoryId: "uncategorized" });
    } else if (tx.direction === "in") {
      out.push({ tx, kind: "income", sign: 1, categoryId: "uncategorized" });
    } else {
      out.push({ tx, kind: "expense", sign: 1, categoryId: "uncategorized" });
    }
  }
  return out;
}

// ---------- account balances ----------

export type AccountBalance = {
  id: string;
  name: string;
  currency: string;
  balanceMinor: number;
  balanceTryMinor: number;
};

/**
 * Per-account balance in the account's currency and in TRY.
 * balanceMinor = opening + signed posted rows (in +, out -, transfer: -/+).
 * Rows in another currency are converted via their own TRY amount, then into
 * the account currency at the account's latest rate.
 * balanceTryMinor = balanceMinor x latest rate (identity for TRY). If no
 * latest rate exists for a foreign account, it falls back to the sum of the
 * signed row TRY amounts (opening ignored).
 * `asOf` (inclusive) limits rows and opening balances to that date.
 */
export function accountBalances(
  accounts: FinAccount[],
  transactions: FinTransaction[],
  latestRates: Record<string, string>,
  asOf?: string,
): AccountBalance[] {
  const byId = new Map<string, { acc: FinAccount; minor: number; tryDelta: number }>();
  for (const acc of accounts) {
    const opening = !asOf || !acc.opening_date || acc.opening_date <= asOf ? acc.opening_balance_minor : 0;
    byId.set(acc.id, { acc, minor: opening, tryDelta: 0 });
  }
  const apply = (id: string | null, tx: FinTransaction, sign: 1 | -1) => {
    const e = id ? byId.get(id) : undefined;
    if (!e) return;
    const t = txTry(tx);
    e.tryDelta += sign * t;
    if (tx.currency === e.acc.currency) e.minor += sign * tx.amount_minor;
    else if (e.acc.currency === "TRY") e.minor += sign * t;
    else {
      const rate = latestRates[e.acc.currency];
      if (rate) e.minor += sign * tryToMinor(t, rate);
    }
  };
  for (const tx of transactions) {
    if (tx.status !== "posted") continue;
    if (asOf && tx.occurred_on > asOf) continue;
    if (tx.direction === "in") apply(tx.account_id, tx, 1);
    else if (tx.direction === "out") apply(tx.account_id, tx, -1);
    else {
      apply(tx.account_id, tx, -1);
      apply(tx.counter_account_id, tx, 1);
    }
  }
  return [...byId.values()].map(({ acc, minor, tryDelta }) => {
    let balanceTry: number;
    if (acc.currency === "TRY") balanceTry = minor;
    else if (latestRates[acc.currency]) balanceTry = convertMinor(minor, latestRates[acc.currency]);
    else balanceTry = tryDelta;
    return {
      id: acc.id,
      name: acc.name,
      currency: acc.currency,
      balanceMinor: minor,
      balanceTryMinor: balanceTry,
    };
  });
}

/** Sum of signed amounts per month for one P&L kind (gross, TRY). */
export function monthTotals(classified: Classified[], kind: PnlKind): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of classified) {
    if (c.kind !== kind) continue;
    const key = monthOf(c.tx.occurred_on);
    m.set(key, (m.get(key) ?? 0) + c.sign * txTry(c.tx));
  }
  return m;
}
