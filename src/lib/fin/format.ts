/** Display formatting. Integer arithmetic only. TRY uses tr-TR style, symbol after. */
import { assertMinor } from "./money";

function group(n: number, sep: string): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

/**
 * TRY "1.234,56 ₺"; USD "$1,234.56"; EUR "€1,234.56"; others "1,234.56 GBP".
 * Negative -> leading minus ("-1.234,56 ₺", "-$5.00").
 */
export function formatMoney(minor: number, currency: string): string {
  assertMinor(minor);
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100);
  const cents = String(abs % 100).padStart(2, "0");
  const sign = minor < 0 ? "-" : "";
  const code = currency.toUpperCase();
  if (code === "TRY") return `${sign}${group(whole, ".")},${cents} ₺`;
  const body = `${group(whole, ",")}.${cents}`;
  if (code === "USD") return `${sign}$${body}`;
  if (code === "EUR") return `${sign}€${body}`;
  return `${sign}${body} ${code}`;
}

/** "2026-12-16" -> "16.12.2026". */
export function formatDateTR(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  if (!m) throw new RangeError(`Invalid date "${date}"`);
  return `${m[3]}.${m[2]}.${m[1]}`;
}

/** Basis points -> percent: 2000 -> "20%", 1250 -> "12.5%", 1205 -> "12.05%". */
export function formatBp(bp: number): string {
  if (!Number.isSafeInteger(bp)) throw new RangeError(`Basis points must be an integer, got ${String(bp)}`);
  const abs = Math.abs(bp);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0").replace(/0+$/, "");
  return `${bp < 0 ? "-" : ""}${whole}${frac ? "." + frac : ""}%`;
}
