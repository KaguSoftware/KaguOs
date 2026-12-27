import { addDays } from "@/lib/utils";
import type { AccentKey } from "@/lib/section-accent";

export type CalendarKind =
  | "todo" | "goal" | "meeting" | "task" | "project" | "phase" | "sprint" | "reminder" | "money" | "contract";

export type CalendarEntry = {
  key: string;
  kind: CalendarKind;
  date: string;
  title: string;
  /** Who, which project, "starts": a few words. */
  detail?: string;
  href: string;
  mine?: boolean;
  done?: boolean;
};

export const KINDS: { key: CalendarKind; label: string; accent: AccentKey }[] = [
  { key: "todo", label: "To-dos", accent: "agreed" },
  { key: "goal", label: "Goals", accent: "agreed" },
  { key: "meeting", label: "Meetings", accent: "agreed" },
  { key: "task", label: "Debug tasks", accent: "debug" },
  { key: "project", label: "Project deadlines", accent: "work" },
  { key: "phase", label: "Client phases", accent: "work" },
  { key: "sprint", label: "Sprints", accent: "learn" },
  { key: "reminder", label: "Reminders", accent: "dashboard" },
  { key: "money", label: "Money", accent: "management" },
  { key: "contract", label: "Contracts", accent: "management" },
];

export const accentOf = Object.fromEntries(KINDS.map((k) => [k.key, k.accent])) as Record<CalendarKind, AccentKey>;

/** "2026-12" if that is what it says, else the month `today` is in. */
export function parseMonth(value: string | undefined, today: string) {
  return value && /^(19|20|21)\d{2}-(0[1-9]|1[0-2])$/.test(value) ? value : today.slice(0, 7);
}

export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** Whole weeks, Monday first, that cover the month. */
export function monthDays(month: string): string[] {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const last = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const start = addDays(first, -lead);
  const days: string[] = [];
  for (let d = start; d <= last || days.length % 7 !== 0; d = addDays(d, 1)) days.push(d);
  return days;
}

export function byDay(entries: CalendarEntry[]) {
  const map = new Map<string, CalendarEntry[]>();
  for (const e of entries) map.set(e.date, [...(map.get(e.date) ?? []), e]);
  // Open before done, mine before others', then by name.
  for (const list of map.values())
    list.sort(
      (a, b) =>
        Number(!!a.done) - Number(!!b.done) ||
        Number(!!b.mine) - Number(!!a.mine) ||
        a.title.localeCompare(b.title)
    );
  return map;
}
