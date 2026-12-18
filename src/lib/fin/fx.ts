/**
 * FX rate resolution and kur farkı.
 *
 * CONVENTION: a TCMB bulletin with `rate_date = D` applies to D itself and to
 * every following day until the next bulletin is published. So a document
 * dated on a weekend or holiday uses the most recent bulletin on or before
 * that date (Sat/Sun -> Friday; a holiday gap -> the last working day).
 * We use ForexBuying (döviz alış).
 */
import { convertMinor } from "./money";
import type { FinFxRate } from "./types";

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parse a YYYY-MM-DD string into a UTC day number; throws RangeError for invalid dates. */
export function isoToDayNumber(date: string): number {
  const m = ISO.exec(date);
  if (!m) throw new RangeError(`Invalid date "${date}", expected YYYY-MM-DD`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new RangeError(`Invalid calendar date "${date}"`);
  }
  return t / 86_400_000;
}

export function dayNumberToIso(n: number): string {
  return new Date(n * 86_400_000).toISOString().slice(0, 10);
}

export function isoAddDays(date: string, days: number): string {
  return dayNumberToIso(isoToDayNumber(date) + days);
}

/** `to - from` in whole days. */
export function isoDaysBetween(from: string, to: string): number {
  return isoToDayNumber(to) - isoToDayNumber(from);
}

export function isoDaysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

export function isWeekend(date: string): boolean {
  const dow = new Date(isoToDayNumber(date) * 86_400_000).getUTCDay();
  return dow === 0 || dow === 6;
}

export function previousDay(date: string): string {
  return isoAddDays(date, -1);
}

export type ResolvedRate = { rate: string; rateDate: string; source: "identity" | "tcmb" | "tcmb_stale" };

/**
 * Find the rate for `currency` on `date` from cached bulletins.
 * - TRY -> identity "1".
 * - Most recent cached ForexBuying with rate_date <= date. Within
 *   `maxLookbackDays` -> 'tcmb'; older -> 'tcmb_stale' (returned, flagged).
 * - Nothing cached on or before `date` -> null.
 */
export function resolveRate(
  date: string,
  currency: string,
  cached: FinFxRate[],
  maxLookbackDays = 10
): ResolvedRate | null {
  const code = currency.trim().toUpperCase();
  if (code === "TRY") return { rate: "1", rateDate: date, source: "identity" };
  const target = isoToDayNumber(date);
  let best: FinFxRate | null = null;
  for (const row of cached) {
    if (row.currency.toUpperCase() !== code || !row.forex_buying) continue;
    if (row.rate_date > date) continue; // ISO strings compare chronologically
    if (!best || row.rate_date > best.rate_date) best = row;
  }
  if (!best) return null;
  const gap = target - isoToDayNumber(best.rate_date);
  return {
    rate: best.forex_buying as string,
    rateDate: best.rate_date,
    source: gap <= maxLookbackDays ? "tcmb" : "tcmb_stale",
  };
}

/**
 * Kur farkı in TRY minor units, signed: convert(amount, paymentRate) -
 * convert(amount, invoiceRate). Positive = gain (rate rose between invoice and
 * payment). `amountMinor` is in the foreign currency.
 */
export function kurFarki(amountMinor: number, invoiceRate: string, paymentRate: string): number {
  return convertMinor(amountMinor, paymentRate) - convertMinor(amountMinor, invoiceRate);
}
