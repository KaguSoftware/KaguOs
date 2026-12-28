/**
 * Calendar days as plain `YYYY-MM-DD` strings. Pure, and free of UI imports, so
 * the write services and tests can use it without pulling in the class helpers.
 */

/**
 * The company's timezone. Kagu is one office in Istanbul, so "today" is one
 * answer for everybody — it must NOT depend on where the code runs.
 */
const COMPANY_TZ = "Europe/Istanbul";

// en-CA formats as YYYY-MM-DD, which is exactly the shape every date-only
// column in this schema uses (`due_on`, `starts_on`, `ends_on`, `occurred_on`).
const companyDateFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: COMPANY_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Today as a plain `YYYY-MM-DD` in ISTANBUL — the right "today" for anything
 * compared against a date-only column.
 *
 * Use this, not `todayLocal()`, for domain dates (deadlines, sprint windows,
 * "is this overdue"). Two failure modes it closes:
 *
 *   - `new Date().toISOString().slice(0, 10)` is UTC. Istanbul is UTC+3, so
 *     between 00:00 and 03:00 local it returns YESTERDAY, and a task due today
 *     renders "Overdue" every morning.
 *   - `todayLocal()` reads the machine clock, which is only correct in a
 *     browser. On the server that's the Vercel runtime — UTC, since there's no
 *     TZ env var and the project deploys to hnd1 — so it reintroduces the exact
 *     same bug while looking like the fix.
 *
 * Intl handles DST, so this stays right across the year.
 */
export function todayInIstanbul(now: Date = new Date()) {
  return companyDateFmt.format(now);
}

/**
 * Today as a plain `YYYY-MM-DD` in the VIEWER'S timezone.
 *
 * Narrow by design: only for things that are genuinely about the person's own
 * clock (a download filename, say). For anything the whole team compares —
 * deadlines, sprint windows, overdue — use `todayInIstanbul()`, or two people
 * in different timezones will disagree about the same task.
 */
export function todayLocal(now: Date = new Date()) {
  const month = `${now.getMonth() + 1}`.padStart(2, "0");
  const day = `${now.getDate()}`.padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * `YYYY-MM-DD` N days after a plain date string. Calendar-correct (month/year
 * roll). Pure string→string: the Date is only ever a calendar calculator built
 * from and read back in the same local frame, so no timezone can leak in.
 */
export function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  const shifted = new Date(y, m - 1, d + days);
  const month = `${shifted.getMonth() + 1}`.padStart(2, "0");
  const day = `${shifted.getDate()}`.padStart(2, "0");
  return `${shifted.getFullYear()}-${month}-${day}`;
}

/**
 * `YYYY-MM-DD` N months after a plain date string, clamped to the end of the
 * month it lands in.
 *
 * The clamp is the whole reason this exists. A payment plan starting on the
 * 31st stepped by native Date arithmetic gives 31 Jan → 3 Mar, which puts a
 * client's February payment in March and then never returns to the 31st again.
 * Clamped, the schedule reads 31 Jan, 28 Feb, 31 Mar — which is what both sides
 * mean by "monthly" and what every bank does.
 *
 * Pure string→string like `addDays`, so no timezone can leak in.
 */
export function addMonths(date: string, months: number) {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(y, m - 1 + months, 1);
  // Day 0 of the following month is the last day of this one.
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  const day = `${Math.min(d, lastDay)}`.padStart(2, "0");
  const month = `${target.getMonth() + 1}`.padStart(2, "0");
  return `${target.getFullYear()}-${month}-${day}`;
}

/**
 * An inclusive span of plain `YYYY-MM-DD` dates — both ends counted.
 *
 * Deliberately strings, not Dates: every date-only column in this schema is a
 * plain calendar day, and `from <= day && day <= to` on `YYYY-MM-DD` strings is
 * both correct and timezone-proof, which `new Date(...)` comparisons are not.
 */
export type DateRange = { from: string; to: string };
