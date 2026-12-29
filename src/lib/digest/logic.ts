import { addDays } from "@/lib/dates";
import { weekday } from "@/lib/agreed/logic";
import { formatMoney } from "@/lib/fin/format";

/**
 * The weekly digest's rules. Pure: one set of rows for everyone goes in, and
 * what one person may see comes out. The page reads through row security and the
 * Monday job does not, so `digestFor` is what keeps the job inside the same
 * limits: every part is behind the access that opens its section.
 */

/** What this person can open in KaguOS. */
export type DigestAccess = {
  debug: boolean;
  work: boolean;
  /** In `team_members`: Agreed. */
  team: boolean;
  /** In `fin_members`: money. Being an admin is not enough. */
  finance: boolean;
};

export type DigestTask = { title: string; owner: string | null; project: string | null; due: string | null };

export type DigestRows = {
  names: Record<string, string>;
  /** Debug tasks finished in the week. */
  tasksDone: DigestTask[];
  /** Open Debug tasks due by the end of the coming week. */
  tasksDue: DigestTask[];
  /** Agreed: finished in the week, and still open and due by the end of the coming week. */
  promisesDone: DigestTask[];
  promisesDue: DigestTask[];
  decisions: string[];
  /** Active projects past their own deadline. */
  projectsLate: { name: string; due: string }[];
  money: DigestMoney | null;
};

export type DigestMoney = {
  inTryMinor: number;
  outTryMinor: number;
  overdueInvoices: number;
  overdueTryMinor: number;
};

export type DigestLine = { text: string; note?: string };
export type DigestSection = {
  key: "yours" | "done" | "late" | "decided" | "money";
  title: string;
  lines: DigestLine[];
  /** How many more there are than the lines shown. */
  more: number;
  href: string;
};
export type Digest = {
  /** One line for the bell, the phone and the subject. Never names an amount. */
  headline: string;
  sections: DigestSection[];
};

/** The last full week, Monday to Sunday. */
export function lastWeek(today: string): { from: string; to: string } {
  const monday = addDays(today, -((weekday(today) + 6) % 7));
  return { from: addDays(monday, -7), to: addDays(monday, -1) };
}

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
export const shortDay = (date: string) => day.format(new Date(`${date}T00:00:00Z`));

const SHOWN = 6;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const byDue = (a: DigestTask, b: DigestTask) => (a.due ?? "").localeCompare(b.due ?? "");

export function digestFor(rows: DigestRows, person: { id: string; access: DigestAccess }, today: string): Digest {
  const { access } = person;
  const tasksDone = access.debug ? rows.tasksDone : [];
  const promisesDone = access.team ? rows.promisesDone : [];
  const due = [
    ...(access.debug ? rows.tasksDue.map((t) => ({ ...t, promise: false })) : []),
    ...(access.team ? rows.promisesDue.map((t) => ({ ...t, promise: true })) : []),
  ].sort(byDue);

  const isLate = (t: DigestTask) => t.due !== null && t.due < today;
  const when = (t: DigestTask) =>
    t.due === null ? undefined : isLate(t) ? `was due ${shortDay(t.due)}` : t.due === today ? "due today" : `due ${shortDay(t.due)}`;
  const first = (id: string | null) => (id && rows.names[id]?.split(" ")[0]) || "Nobody yet";

  const sections: DigestSection[] = [];
  const add = (key: DigestSection["key"], title: string, href: string, lines: DigestLine[]) => {
    if (lines.length > 0) {
      sections.push({ key, title, href, lines: lines.slice(0, SHOWN), more: Math.max(0, lines.length - SHOWN) });
    }
  };

  const mine = due.filter((t) => t.owner === person.id);
  add("yours", "Yours to do", mine.some((t) => t.promise) ? "/agreed" : "/debug", mine.map((t) => ({ text: t.title, note: when(t) })));

  // Debug by project, because forty finished titles is not a summary.
  const perProject = new Map<string, number>();
  for (const t of tasksDone) perProject.set(t.project ?? "No project", (perProject.get(t.project ?? "No project") ?? 0) + 1);
  add("done", "Done last week", access.debug ? "/debug" : "/agreed", [
    ...promisesDone.map((t) => ({ text: t.title, note: first(t.owner) })),
    ...[...perProject]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, n]) => ({ text: name, note: count(n, "task") })),
  ]);

  const lateOthers = due.filter((t) => isLate(t) && t.owner !== person.id);
  const projectsLate = access.work ? rows.projectsLate : [];
  add("late", "Late, across the team", access.debug ? "/debug" : access.team ? "/agreed/weekly" : "/work", [
    ...projectsLate.map((p) => ({ text: p.name, note: `project was due ${shortDay(p.due)}` })),
    ...lateOthers.map((t) => ({ text: t.title, note: `${first(t.owner)}, ${when(t)}` })),
  ]);

  add("decided", "Decided last week", "/agreed/decisions", access.team ? rows.decisions.map((text) => ({ text })) : []);

  const money = access.finance ? rows.money : null;
  if (money && (money.inTryMinor !== 0 || money.outTryMinor !== 0 || money.overdueInvoices > 0)) {
    add("money", "Money last week", "/finance", [
      { text: "Came in", note: formatMoney(money.inTryMinor, "TRY") },
      { text: "Went out", note: formatMoney(money.outTryMinor, "TRY") },
      ...(money.overdueInvoices > 0
        ? [{ text: count(money.overdueInvoices, "overdue invoice"), note: formatMoney(money.overdueTryMinor, "TRY") }]
        : []),
    ]);
  }

  const done = tasksDone.length + promisesDone.length;
  const late = due.filter(isLate).length + projectsLate.length;
  return {
    headline: `Last week at Kagu: ${done} done, ${late === 0 ? "nothing late" : `${late} late`}`,
    sections,
  };
}
