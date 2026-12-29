import { describe, expect, it } from "vitest";
import { digestFor, lastWeek, type DigestAccess, type DigestRows } from "../logic";

const TODAY = "2027-01-04"; // a Monday
const all: DigestAccess = { debug: true, work: true, team: true, finance: true };
const task = (title: string, owner: string | null, due: string | null, project: string | null = null) => ({ title, owner, due, project });
const rows: DigestRows = {
  names: { me: "Sara Demir", you: "Ali Kaya" },
  tasksDone: [task("a", "me", null, "Padel"), task("b", "you", null, "Padel"), task("c", null, null)],
  tasksDue: [task("my late task", "me", "2027-01-01"), task("their late task", "you", "2026-12-30"), task("their next task", "you", "2027-01-06")],
  promisesDone: [task("a kept promise", "you", "2026-12-30")],
  promisesDue: [task("my promise", "me", "2027-01-04"), task("a late promise", "you", "2027-01-02")],
  decisions: ["We raise prices"],
  projectsLate: [{ name: "Old project", due: "2026-12-01" }],
  money: { inTryMinor: 123456, outTryMinor: 5000, overdueInvoices: 2, overdueTryMinor: 777700 },
};
const see = (access: Partial<DigestAccess>, r = rows) =>
  digestFor(r, { id: "me", access: { debug: false, work: false, team: false, finance: false, ...access } }, TODAY);
const lines = (d: ReturnType<typeof see>, key: string) =>
  d.sections.find((s) => s.key === key)?.lines.map((l) => [l.text, l.note].filter(Boolean).join(" | "));

describe("lastWeek", () => {
  it.each([
    ["2027-01-04", "2026-12-28", "2027-01-03"], // Monday
    ["2027-01-03", "2026-12-21", "2026-12-27"], // Sunday still belongs to its own week
    ["2027-01-05", "2026-12-28", "2027-01-03"],
  ])("on %s it is %s to %s", (today, from, to) => expect(lastWeek(today)).toEqual({ from, to }));
});

describe("digestFor", () => {
  it("puts your own work first, latest deadline last, and other people's only once late", () => {
    const d = see(all);
    expect(d.sections.map((s) => s.key)).toEqual(["yours", "done", "late", "decided", "money"]);
    expect(lines(d, "yours")).toEqual(["my late task | was due 1 Jan", "my promise | due today"]);
    expect(lines(d, "late")).toEqual([
      "Old project | project was due 1 Dec",
      "their late task | Ali, was due 30 Dec",
      "a late promise | Ali, was due 2 Jan",
    ]);
    expect(lines(d, "done")).toEqual(["a kept promise | Ali", "Padel | 2 tasks", "No project | 1 task"]);
    expect(d.headline).toBe("Last week at Kagu: 4 done, 4 late");
  });

  it("shows money to finance members only, admins included", () => {
    expect(lines(see(all), "money")).toEqual(["Came in | 1.234,56 ₺", "Went out | 50,00 ₺", "2 overdue invoices | 7.777,00 ₺"]);
    const admin = see({ debug: true, work: true, team: true });
    expect(JSON.stringify(admin)).not.toMatch(/₺|invoice/);
  });

  it("never puts an amount in the headline, which reaches a lock screen", () => {
    expect(see(all).headline).not.toMatch(/₺/);
  });

  it("keeps Agreed to its members and Debug to its section", () => {
    const debug = JSON.stringify(see({ debug: true }));
    expect(debug).not.toMatch(/promise|raise prices|Old project/);
    const team = JSON.stringify(see({ team: true }));
    expect(team).not.toMatch(/late task|Padel|Old project/);
  });

  it("has nothing for someone who can open nothing", () => {
    expect(see({}).sections).toEqual([]);
  });

  it("shortens a long list and says how much is left", () => {
    const many = { ...rows, tasksDue: Array.from({ length: 9 }, (_, i) => task(`t${i}`, "me", "2027-01-05")) };
    const yours = see({ debug: true }, many).sections[0];
    expect([yours.lines.length, yours.more]).toEqual([6, 3]);
  });
});
