import { describe, expect, it } from "vitest";
import {
  dateChips,
  dueLabel,
  isLate,
  needsMySettling,
  needsMyYes,
  pollTally,
  recapText,
  replacedBy,
  weeklyFor,
} from "@/lib/agreed/logic";
import type { TeamDecision, TeamItem, TeamMeeting, TeamPoll } from "@/lib/agreed/types";

const people = [
  { id: "a", name: "Ada One", color: "red" },
  { id: "b", name: "Bo Two", color: "blue" },
];

const item = (over: Partial<TeamItem>): TeamItem => ({
  id: "i",
  kind: "todo",
  title: "Ship it",
  done_when: null,
  owner_id: "a",
  given_by: "b",
  due_on: "2026-12-28",
  reply: "waiting",
  suggested_on: null,
  suggested_note: null,
  project_id: null,
  meeting_id: null,
  done_at: null,
  created_at: "2026-12-20T10:00:00Z",
  ...over,
});

const decision = (over: Partial<TeamDecision>): TeamDecision => ({
  id: "d",
  meeting_id: null,
  body: "Use one list",
  reason: null,
  decided_on: "2026-12-28",
  replaces_id: null,
  poll_id: null,
  created_by: "a",
  created_at: "2026-12-28T10:00:00Z",
  ...over,
});

const meeting: TeamMeeting = {
  id: "m",
  title: "Weekly call",
  held_on: "2026-12-28",
  attendees: [],
  notes: null,
  closed_at: null,
  created_by: "a",
  created_at: "2026-12-28T10:00:00Z",
};

describe("late", () => {
  it("is late only after the day itself, and never once done", () => {
    expect(isLate(item({}), "2026-12-28")).toBe(false);
    expect(isLate(item({}), "2026-12-29")).toBe(true);
    expect(isLate(item({ done_at: "2026-12-30T00:00:00Z" }), "2026-12-31")).toBe(false);
  });

  it("names the date the way people say it", () => {
    const today = "2026-12-28"; // a Monday
    expect(dueLabel("2026-12-28", today)).toBe("Today");
    expect(dueLabel("2026-12-29", today)).toBe("Tomorrow");
    expect(dueLabel("2027-01-01", today)).toBe("Friday");
    expect(dueLabel("2026-12-27", today)).toBe("1 day late");
    expect(dueLabel("2026-12-20", today)).toBe("8 days late");
    expect(dueLabel("2027-01-20", today)).toMatch(/2027|Jan/);
  });
});

describe("dateChips", () => {
  it("never offers the same day twice or today", () => {
    // Monday, Thursday (Friday is tomorrow), Friday (next Friday is in a week).
    for (const today of ["2026-12-28", "2026-12-31", "2027-01-01"]) {
      const dates = dateChips(today).map((c) => c.date);
      expect(new Set(dates).size).toBe(dates.length);
      expect(dates.every((d) => d > today)).toBe(true);
    }
  });
});

describe("saying yes", () => {
  it("asks the owner to confirm and the giver to settle", () => {
    expect(needsMyYes(item({}), "a")).toBe(true);
    expect(needsMyYes(item({}), "b")).toBe(false);
    expect(needsMyYes(item({ reply: "confirmed" }), "a")).toBe(false);
    const asked = item({ reply: "suggested", suggested_on: "2027-01-05" });
    expect(needsMyYes(asked, "a")).toBe(false);
    expect(needsMySettling(asked, "b")).toBe(true);
    expect(needsMySettling(asked, "a")).toBe(false);
  });
});

describe("replacedBy", () => {
  it("maps the old decision to the new one", () => {
    const old = decision({ id: "old" });
    const now = decision({ id: "new", replaces_id: "old" });
    expect(replacedBy([now, old]).get("old")?.id).toBe("new");
    expect(replacedBy([now, old]).has("new")).toBe(false);
  });
});

describe("pollTally", () => {
  const poll: TeamPoll = {
    id: "p",
    meeting_id: null,
    question: "Which?",
    closed_at: null,
    created_by: "a",
    created_at: "",
    saved: false,
    options: [
      { id: "y", label: "Yes", position: 1 },
      { id: "n", label: "No", position: 2 },
    ],
    votes: [],
  };
  it("has no leader without votes and several on a tie", () => {
    expect(pollTally(poll).leaders).toEqual([]);
    const tie = pollTally({
      ...poll,
      votes: [
        { user_id: "a", option_id: "y" },
        { user_id: "b", option_id: "n" },
      ],
    });
    expect(tie.leaders).toHaveLength(2);
  });
});

describe("weeklyFor", () => {
  const today = "2026-12-28";
  const since = "2026-12-21";
  it("keeps what is late on the agenda, however old, and drops old finished work", () => {
    const items = [
      item({ id: "ancient", due_on: "2026-10-01" }),
      item({ id: "week", due_on: "2026-12-24", done_at: "2026-12-23T09:00:00Z" }),
      item({ id: "early", due_on: "2027-01-10", done_at: "2026-12-26T09:00:00Z" }),
      item({ id: "gone", due_on: "2026-12-10", done_at: "2026-12-11T09:00:00Z" }),
      item({ id: "next", due_on: "2026-12-30" }),
      item({ id: "other", owner_id: "b", due_on: "2026-12-24" }),
    ];
    const { promised, next } = weeklyFor("a", items, since, today);
    expect(promised.map((i) => i.id)).toEqual(["ancient", "week", "early"]);
    expect(next.map((i) => i.id)).toEqual(["next"]);
  });
});

describe("recapText", () => {
  it("lists decisions, then to-dos by person with their dates", () => {
    const text = recapText({
      meeting,
      people,
      decisions: [decision({ reason: "less to check" })],
      items: [
        item({ id: "2", owner_id: "b", title: "Call the bank" }),
        item({ id: "1", title: "Ship it", due_on: "2027-01-01" }),
        item({ id: "3", title: "Finished", done_at: "2026-12-28T10:00:00Z" }),
      ],
    });
    expect(text).toBe(
      [
        "*Weekly call*",
        "Mon 28 Dec",
        "",
        "*Decided*",
        "• Use one list (less to check)",
        "",
        "*To do*",
        "Ada:",
        "• Ship it, by Fri 1 Jan",
        "Bo:",
        "• Call the bank, by Mon 28 Dec",
      ].join("\n")
    );
  });
  it("says so when nothing came of it", () => {
    expect(recapText({ meeting, people, decisions: [], items: [] })).toContain("Nothing was decided");
  });
});
