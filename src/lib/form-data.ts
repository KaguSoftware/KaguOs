/** Readers for the FormData a server action receives. Pure, so usable on either side. */

/** Trimmed string from FormData ("" when absent). */
export function text(fd: FormData, name: string): string {
  return String(fd.get(name) ?? "").trim();
}

/** Trimmed string or undefined when empty, what the optional zod fields want. */
export function opt(fd: FormData, name: string): string | undefined {
  return text(fd, name) || undefined;
}

/** Trimmed string or null when empty, cut to `max`. What a nullable column wants. */
export function textOrNull(fd: FormData, name: string, max?: number): string | null {
  return text(fd, name).slice(0, max) || null;
}

/** A safe integer, or undefined for blank or junk. */
export function intField(fd: FormData, name: string): number | undefined {
  const raw = text(fd, name);
  if (!raw) return undefined;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : undefined;
}

/**
 * Positive minor units from AmountInput's hidden field, which already carries
 * an INTEGER number of kurus / cents ("123450"). Never re-scaled.
 */
export function minorOrNull(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Optional decimal (hours): a finite non-negative number or null. */
export function decimalOrNull(raw: string): number | null {
  if (!raw) return null;
  const n = Number(raw.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function intOr(raw: string, fallback: number): number {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) ? n : fallback;
}

/** First readable message from a zod error. */
export function firstIssue(error: { issues: { path: PropertyKey[]; message: string }[] }): string {
  const issue = error.issues[0];
  if (!issue) return "Something in the form is not valid.";
  const where = issue.path.length ? `${issue.path.map(String).join(".")}: ` : "";
  return `${where}${issue.message}`;
}

/**
 * `value` when it is one of `allowed`, else `fallback`. For enum-like fields.
 *
 * Server actions are reachable by direct POST, not only through the form, so
 * every enum arrives as an untrusted string. The database would refuse a bad
 * one; this saves the round-trip.
 */
export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.find((option) => option === value) ?? fallback;
}
