/**
 * Recurring-rule date maths.
 *
 * Occurrence 0 is the rule's `next_date`. Occurrence k >= 1 is recomputed from
 * the anchor every time (base month + k x step months, day = anchor_day clamped
 * to that month's length), never by stepping the previous clamped date, so a
 * rule anchored on the 31st goes Jan 31, Feb 28, Mar 31 ... without drifting.
 * `anchor_day` null means the day of `next_date`.
 */
import { isoDaysInMonth, isoToDayNumber } from "./fx";

export type RecurringShape = {
  interval: "monthly" | "yearly" | "custom";
  interval_months: number;
  anchor_day: number | null;
  next_date: string;
  end_date?: string | null;
};

function stepMonths(rule: RecurringShape): number {
  if (rule.interval === "monthly") return 1;
  if (rule.interval === "yearly") return 12;
  if (!Number.isInteger(rule.interval_months) || rule.interval_months < 1) {
    throw new RangeError(`interval_months must be a positive integer, got ${String(rule.interval_months)}`);
  }
  return rule.interval_months;
}

function pad(n: number, w = 2): string {
  return String(n).padStart(w, "0");
}

/** The k-th occurrence (k >= 0) of the rule, ignoring end_date. */
function occurrence(rule: RecurringShape, k: number): string {
  if (k === 0) return rule.next_date;
  isoToDayNumber(rule.next_date);
  const y0 = Number(rule.next_date.slice(0, 4));
  const m0 = Number(rule.next_date.slice(5, 7)) - 1;
  const anchor = rule.anchor_day ?? Number(rule.next_date.slice(8, 10));
  if (!Number.isInteger(anchor) || anchor < 1 || anchor > 31) throw new RangeError(`anchor_day must be 1..31, got ${String(anchor)}`);
  const idx = y0 * 12 + m0 + k * stepMonths(rule);
  const y = Math.floor(idx / 12);
  const m = (idx % 12) + 1;
  return `${pad(y, 4)}-${pad(m)}-${pad(Math.min(anchor, isoDaysInMonth(y, m)))}`;
}

/**
 * The anchor day a rule should have once its next date is `nextDate`. A date
 * still on the anchor's schedule (28 Feb for the 31st) keeps it; any other date
 * is a new charge day, and the dates after it follow.
 */
export function anchorDayFor(nextDate: string, anchorDay: number | null): number | null {
  if (anchorDay === null) return null;
  const day = Number(nextDate.slice(8, 10));
  const last = isoDaysInMonth(Number(nextDate.slice(0, 4)), Number(nextDate.slice(5, 7)));
  return day === Math.min(anchorDay, last) ? anchorDay : day;
}

function pastEnd(rule: RecurringShape, date: string): boolean {
  return !!rule.end_date && date > rule.end_date;
}

/**
 * First occurrence strictly after `after` (YYYY-MM-DD), or null when the rule's
 * end_date has passed. Note the return type: `string | null`.
 */
export function nextOccurrence(rule: RecurringShape, after: string): string | null {
  isoToDayNumber(after);
  const step = stepMonths(rule);
  let k = 0;
  if (after >= rule.next_date) {
    const afterIdx = Number(after.slice(0, 4)) * 12 + Number(after.slice(5, 7)) - 1;
    const baseIdx = Number(rule.next_date.slice(0, 4)) * 12 + Number(rule.next_date.slice(5, 7)) - 1;
    k = Math.max(1, Math.floor((afterIdx - baseIdx) / step));
    while (k > 1 && occurrence(rule, k - 1) > after) k--; // never overshoot
  }
  for (;;) {
    const d = occurrence(rule, k);
    if (pastEnd(rule, d)) return null;
    if (d > after) return d;
    k++;
  }
}

/** All occurrences d with from <= d <= to (inclusive), ascending, honouring end_date. */
export function occurrencesBetween(rule: RecurringShape, from: string, to: string): string[] {
  isoToDayNumber(from);
  isoToDayNumber(to);
  const out: string[] = [];
  if (from > to) return out;
  const step = stepMonths(rule);
  let k = 0;
  if (from > rule.next_date) {
    const fromIdx = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1;
    const baseIdx = Number(rule.next_date.slice(0, 4)) * 12 + Number(rule.next_date.slice(5, 7)) - 1;
    k = Math.max(0, Math.floor((fromIdx - baseIdx) / step) - 1);
  }
  for (;; k++) {
    const d = occurrence(rule, k);
    if (d > to || pastEnd(rule, d)) break;
    if (d >= from) out.push(d);
  }
  return out;
}
