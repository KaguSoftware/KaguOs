import { addDays, formatDate } from "@/lib/utils";
import type {
  TeamDecision,
  TeamItem,
  TeamMeeting,
  TeamPerson,
  TeamPoll,
} from "@/lib/agreed/types";

/** Pure rules, shared by server pages and client components. No clock is read
    here: `today` is always todayInIstanbul(), passed in. */

export function isLate(item: Pick<TeamItem, "due_on" | "done_at">, today: string) {
  return !item.done_at && item.due_on < today;
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function weekday(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** "Today", "Tomorrow", "Friday", "3 days late", or the date itself. */
export function dueLabel(due: string, today: string) {
  const d = daysBetween(today, due);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d === -1) return "1 day late";
  if (d < 0) return `${-d} days late`;
  if (d < 7) return WEEKDAYS[weekday(due)];
  return formatDate(due);
}

/** The one-tap dates in the composer. */
export function dateChips(today: string): { key: string; label: string; date: string }[] {
  // The next Friday that isn't today or tomorrow's chip said twice.
  const toFriday = (5 - weekday(today) + 7) % 7 || 7;
  const chips = [
    { key: "tomorrow", label: "Tomorrow", date: addDays(today, 1) },
    { key: "friday", label: "Friday", date: addDays(today, toFriday) },
    { key: "week", label: "In a week", date: addDays(today, 7) },
    { key: "two", label: "In 2 weeks", date: addDays(today, 14) },
  ];
  return chips.filter((c, i) => chips.findIndex((x) => x.date === c.date) === i);
}

/** Late first, then by date; the oldest promise first within a day. */
export function byDue(a: TeamItem, b: TeamItem) {
  return a.due_on.localeCompare(b.due_on) || a.created_at.localeCompare(b.created_at);
}

/** Does this need `me` to answer: my own item, still waiting for my yes. */
export function needsMyYes(item: TeamItem, me: string) {
  return !item.done_at && item.owner_id === me && item.reply === "waiting";
}

/** Someone asked me for another date. */
export function needsMySettling(item: TeamItem, me: string) {
  return !item.done_at && item.given_by === me && item.reply === "suggested";
}

/** old decision id → the decision that replaced it. */
export function replacedBy(decisions: TeamDecision[]) {
  const map = new Map<string, TeamDecision>();
  for (const d of decisions) if (d.replaces_id) map.set(d.replaces_id, d);
  return map;
}

export function pollTally(poll: TeamPoll) {
  const rows = [...poll.options]
    .sort((a, b) => a.position - b.position)
    .map((o) => ({
      ...o,
      voters: poll.votes.filter((v) => v.option_id === o.id).map((v) => v.user_id),
    }));
  const top = Math.max(0, ...rows.map((r) => r.voters.length));
  const leaders = top > 0 ? rows.filter((r) => r.voters.length === top) : [];
  return { rows, leaders };
}

/**
 * The weekly call, per person: what they had promised by now, and what is next.
 *
 * "Promised" is everything due since the last call (`since`, exclusive) up to
 * today, plus anything older that is still open: a late item stays on the
 * agenda until it is done, it doesn't age out of sight. Something finished
 * since then counts too, even if it wasn't due yet.
 */
export function weeklyFor(personId: string, items: TeamItem[], since: string, today: string) {
  const mine = items.filter((i) => i.owner_id === personId);
  const doneDay = (i: TeamItem) =>
    i.done_at ? new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(i.done_at)) : null;
  const promised = mine
    .filter((i) => {
      const done = doneDay(i);
      return done ? done > since || (i.due_on > since && i.due_on <= today) : i.due_on <= today;
    })
    .sort((a, b) => Number(!!a.done_at) - Number(!!b.done_at) || byDue(a, b));
  const next = mine.filter((i) => !i.done_at && i.due_on > today).sort(byDue);
  return { promised, next };
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
    .format(new Date(`${iso}T00:00:00Z`))
    .replace(",", "");

/** The plain-text recap for WhatsApp. `*bold*` is WhatsApp's own markup and
    still reads fine anywhere else. */
export function recapText(input: {
  meeting: TeamMeeting;
  decisions: TeamDecision[];
  items: TeamItem[];
  polls?: TeamPoll[];
  people: TeamPerson[];
}) {
  const { meeting, decisions, items, polls = [], people } = input;
  const first = (id: string) => people.find((p) => p.id === id)?.name.split(" ")[0] ?? "Someone";
  const lines = [`*${meeting.title}*`, shortDate(meeting.held_on)];

  if (decisions.length > 0) {
    lines.push("", "*Decided*");
    for (const d of decisions) lines.push(`• ${d.body}${d.reason ? ` (${d.reason})` : ""}`);
  }
  const open = items.filter((i) => !i.done_at);
  if (open.length > 0) {
    lines.push("", "*To do*");
    const owners = [...people.map((p) => p.id), ...open.map((i) => i.owner_id)];
    for (const owner of new Set(owners)) {
      const theirs = open.filter((i) => i.owner_id === owner).sort(byDue);
      if (theirs.length === 0) continue;
      lines.push(`${first(owner)}:`);
      for (const i of theirs) lines.push(`• ${i.title}, by ${shortDate(i.due_on)}`);
    }
  }
  const undecided = polls.filter((p) => !p.closed_at);
  if (undecided.length > 0) {
    lines.push("", "*Still voting*");
    for (const p of undecided) lines.push(`• ${p.question}`);
  }
  if (lines.length === 2) lines.push("", "Nothing was decided or handed out.");
  return lines.join("\n");
}
