/** Digits in groups: "1,234", "1.234.567", "12,34,567". */
const GROUPED = /^\d+([.,]\d{2,3})*[.,]\d{3}$/;

/**
 * What a numeric field keeps of the text typed or pasted into it: digits and at
 * most one dot. A lone separator is always the decimal one ("12,5" → "12.5").
 * With several, the text is read as a grouped number when it looks like one
 * ("1,234.50" and "1.234,50" → "1234.50", "1,234,567" → "1234567").
 *
 * It runs on every keystroke, so it also sees "1.234." on the way to a typed
 * "1,234.50": the second separator is what proves the first was grouping.
 * A stray extra separator ("12.5.") is dropped, never read as grouping, which
 * would silently turn 12.5 into 125.
 */
export function normalizeNumberText(raw: string): string {
  const text = raw.replace(/[^0-9.,]/g, "");
  const separators = text.replace(/\d/g, "");
  if (separators.length <= 1) return text.replace(",", ".");

  const last = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
  const head = text.slice(0, last);
  const tail = text.slice(last + 1);
  if (new Set(separators).size === 1 && GROUPED.test(text)) return text.replace(/[.,]/g, "");
  if (GROUPED.test(head) && (tail === "" || new Set(separators).size === 2)) {
    return `${head.replace(/[.,]/g, "")}.${tail}`;
  }
  if (tail === "") return normalizeNumberText(head);

  const dotted = text.replace(/,/g, ".");
  const first = dotted.indexOf(".");
  return dotted.slice(0, first + 1) + dotted.slice(first + 1).replace(/\./g, "");
}
