/**
 * Money primitives for Finance v2 (PLAN D4, D5).
 *
 * - Amounts are integer minor units (kuruş / cents) held in a JS `number` that
 *   must be a safe integer. Every helper asserts this and throws RangeError.
 * - Exchange rates are decimal STRINGS (numeric(18,6) in the DB). They are
 *   never parsed to a float: they are converted to scaled BigInt ("micro" =
 *   rate x 10^6) and all multiplication / division is done in BigInt.
 * - Percentages are basis points (2000 = 20%).
 * - `roundDiv` is the ONLY rounding function: half away from zero.
 */

const MAX = BigInt(Number.MAX_SAFE_INTEGER);
const MIN = -MAX;

/** Number of decimal places carried by a rate (micro = rate x 10^6). */
export const RATE_SCALE = 6;
const RATE_UNIT = BigInt(1000000);

/** Assert `n` is a safe integer minor-unit amount. Returns it for chaining. */
export function assertMinor(n: number): number {
  if (typeof n !== "number" || !Number.isSafeInteger(n)) {
    throw new RangeError(`Money must be a safe integer of minor units, got ${String(n)}`);
  }
  return n;
}

/** Convert a BigInt result back to a safe-integer number, or throw RangeError. */
export function bigToMinor(b: bigint): number {
  if (b > MAX || b < MIN) {
    throw new RangeError(`Money amount ${b.toString()} exceeds the safe integer range`);
  }
  return Number(b);
}

/**
 * Divide `num / den` and round HALF AWAY FROM ZERO (2.5 -> 3, -2.5 -> -3,
 * 2.4 -> 2, -2.4 -> -2). This is the single rounding rule of Finance v2 and is
 * mirrored by `private.fin_round_div()` in SQL. `den` must be non-zero.
 */
export function roundDiv(num: bigint, den: bigint): bigint {
  if (den === BigInt(0)) throw new RangeError("Division by zero");
  if (den < BigInt(0)) {
    num = -num;
    den = -den;
  }
  const negative = num < BigInt(0);
  const abs = negative ? -num : num;
  const q = abs / den;
  const r = abs % den;
  const rounded = r * BigInt(2) >= den ? q + BigInt(1) : q;
  return negative ? -rounded : rounded;
}

/** Sum of minor-unit amounts. Throws RangeError if any value or the total is unsafe. */
export function sumMinor(values: number[]): number {
  let total = BigInt(0);
  for (const v of values) total += BigInt(assertMinor(v));
  return bigToMinor(total);
}

/** amount x bp / 10000, rounded half away from zero. */
export function applyBp(amountMinor: number, bp: number): number {
  assertMinor(amountMinor);
  if (!Number.isSafeInteger(bp)) throw new RangeError(`Basis points must be an integer, got ${String(bp)}`);
  return bigToMinor(roundDiv(BigInt(amountMinor) * BigInt(bp), BigInt(10000)));
}

/**
 * Parse a decimal string ("34.1234") into { digits, scale } without any float
 * arithmetic. `value = digits / 10^scale`. Non-negative only.
 */
export function parseDecimal(input: string | number, maxScale = 12): { digits: bigint; scale: number } {
  // PostgREST serialises numeric(18,6) columns (fin_fx_rates, fx_rate on rows)
  // as JSON NUMBERS, so a rate read from the database arrives as 51.1883, not
  // "51.1883". String() of a finite double is its shortest round-trip form,
  // which for a ≤6-dp rate is exactly the decimal that was stored; exponent
  // forms (1e21, 1e-7) are refused by the regex below rather than misread.
  const s =
    typeof input === "string"
      ? input.trim()
      : typeof input === "number" && Number.isFinite(input)
        ? String(input)
        : "";
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) throw new RangeError(`Invalid decimal "${String(input)}"`);
  const frac = m[2] ?? "";
  if (frac.length > maxScale) throw new RangeError(`Too many decimals in "${input}"`);
  return { digits: BigInt(m[1] + frac), scale: frac.length };
}

/** Render a scaled integer as a decimal string with exactly `scale` places. */
export function formatScaled(value: bigint, scale: number): string {
  const negative = value < BigInt(0);
  const abs = (negative ? -value : value).toString().padStart(scale + 1, "0");
  const whole = abs.slice(0, abs.length - scale);
  const frac = abs.slice(abs.length - scale);
  return `${negative ? "-" : ""}${whole}${scale > 0 ? "." + frac : ""}`;
}

/** "34.1234" -> BigInt(34123400) (rate x 10^6). Rejects more than 6 decimals and non-positive rates. */
export function rateToMicro(rate: string | number): bigint {
  const { digits, scale } = parseDecimal(rate, RATE_SCALE);
  const micro = digits * BigInt(10) ** BigInt(RATE_SCALE - scale);
  if (micro <= BigInt(0)) throw new RangeError(`Rate must be positive, got "${rate}"`);
  return micro;
}

/** Foreign minor units -> TRY minor units at `rate` (TRY per 1 foreign unit). Half away from zero. */
export function convertMinor(amountMinor: number, rate: string | number): number {
  assertMinor(amountMinor);
  return bigToMinor(roundDiv(BigInt(amountMinor) * rateToMicro(rate), RATE_UNIT));
}

/**
 * What an amount FIELD holds, in minor units: parseMajor, but forgiving of what
 * people leave behind while typing ("12.", ".5") and rounding extra decimals
 * ("0.345") instead of refusing them. null for empty or unreadable text.
 */
export function parseTypedAmount(input: string): number | null {
  const s = input.trim().replace(/^[.,](?=\d)/, "0$&").replace(/[.,]$/, "");
  if (!s) return null;
  try {
    return parseMajor(s);
  } catch {
    const m = /^(\d+)[.,](\d{3,})$/.exec(s);
    if (!m) return null;
    try {
      return bigToMinor(roundDiv(BigInt(m[1] + m[2]), BigInt("1" + "0".repeat(m[2].length - 2))));
    } catch {
      return null;
    }
  }
}

/**
 * Parse a user-typed amount into minor units. Accepts "1.234,56" (TR),
 * "1,234.56" (EN), "1234.56", "1234,56", "1234", "-12,5", "+7". When both
 * separators appear the LAST one is the decimal separator. A lone separator
 * followed by exactly three digits (and a 1-3 digit integer part) is a
 * thousands separator ("1.234" = 1234). Anything else with more than 2
 * decimals, or any garbage, throws RangeError.
 */
export function parseMajor(input: string): number {
  if (typeof input !== "string") throw new RangeError("Amount must be a string");
  let s = input.replace(/[\s\u00a0\u202f']/g, "");
  let negative = false;
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  } else if (s.startsWith("+")) {
    s = s.slice(1);
  }
  if (!/^[\d.,]+$/.test(s) || !/^\d/.test(s)) throw new RangeError(`Invalid amount "${input}"`);

  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let intPart: string;
  let fracPart = "";

  const groupedBy = (str: string, sep: string) =>
    new RegExp(`^\\d{1,3}(\\${sep}\\d{3})+$`).test(str);

  if (lastDot >= 0 && lastComma >= 0) {
    const decimalSep = lastDot > lastComma ? "." : ",";
    const thousandsSep = decimalSep === "." ? "," : ".";
    const idx = s.lastIndexOf(decimalSep);
    const left = s.slice(0, idx);
    fracPart = s.slice(idx + 1);
    if (!groupedBy(left, thousandsSep)) throw new RangeError(`Invalid amount "${input}"`);
    intPart = left.split(thousandsSep).join("");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",";
    const count = s.split(sep).length - 1;
    const idx = s.lastIndexOf(sep);
    const left = s.slice(0, idx);
    const right = s.slice(idx + 1);
    if (count > 1) {
      if (!groupedBy(s, sep)) throw new RangeError(`Invalid amount "${input}"`);
      intPart = s.split(sep).join("");
    } else if (right.length === 3 && left.length >= 1 && left.length <= 3 && left !== "0") {
      intPart = left + right; // thousands separator
    } else {
      if (right === "") throw new RangeError(`Invalid amount "${input}"`);
      intPart = left;
      fracPart = right;
    }
  } else {
    intPart = s;
  }

  if (!/^\d+$/.test(intPart)) throw new RangeError(`Invalid amount "${input}"`);
  if (fracPart !== "" && !/^\d{1,2}$/.test(fracPart)) {
    throw new RangeError(`Invalid amount "${input}" (max 2 decimals)`);
  }
  const minor = BigInt(intPart) * BigInt(100) + BigInt(fracPart.padEnd(2, "0") || "0");
  return bigToMinor(negative ? -minor : minor);
}
