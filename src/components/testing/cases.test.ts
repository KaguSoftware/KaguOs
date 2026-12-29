import { describe, expect, it } from "vitest";
import {
  applyChanges,
  doubtOthers,
  NOTHING_HELD,
  sortTallies,
  startLoad,
  takeChanges,
  takeSnapshot,
  toSummary,
  type CaseSummary,
} from "@/components/testing/cases";

const check = (id: string, minute: number, status = "untested") =>
  toSummary({
    id,
    status,
    title: id,
    updated_at: `2026-01-01T10:0${minute}:00+00:00`,
  }) as CaseSummary;

describe("applyChanges", () => {
  const a = check("a", 1);
  const b = check("b", 1);

  it("updates in place, adds at the end and removes", () => {
    const a2 = check("a", 2, "pass");
    const c = check("c", 2);
    expect(applyChanges([a, b], [{ id: "a", row: a2 }, { id: "c", row: c }])).toEqual([a2, b, c]);
    expect(applyChanges([a, b], [{ id: "a", row: null }])).toEqual([b]);
  });

  it("keeps a newer copy it already holds", () => {
    const newer = check("a", 5, "fail");
    expect(applyChanges([newer], [{ id: "a", row: a }])).toEqual([newer]);
  });
});

describe("toSummary", () => {
  it("drops the long text", () => {
    const row = toSummary({ id: "a", steps: "1. Open", expected: "It opens" });
    expect(row).not.toHaveProperty("steps");
    expect(row).not.toHaveProperty("expected");
  });
});

describe("the projects the board holds", () => {
  const of = (project: string, id: string, minute: number, status?: string) => ({
    ...check(id, minute, status),
    project_id: project,
  });
  const ids = (held: { cases: readonly CaseSummary[] }) => held.cases.map((c) => c.id);
  const onA = takeSnapshot(NOTHING_HELD, "A", [of("A", "a1", 1)]);

  it("adds a second project without touching the first", () => {
    const both = takeSnapshot(startLoad(onA, "B"), "B", [of("B", "b1", 1)]);
    expect(ids(both)).toEqual(["a1", "b1"]);
    expect(both.projects.get("A")?.current).toBe(true);
  });

  it("keeps changes that arrive while a project loads", () => {
    const loading = takeChanges(startLoad(onA, "B"), [
      { id: "b1", row: of("B", "b1", 5, "pass") },
      { id: "b2", row: null },
    ]);
    expect(loading.projects.get("B")?.ready).toBe(false);
    const both = takeSnapshot(loading, "B", [of("B", "b1", 1), of("B", "b2", 1)]);
    expect(both.cases.filter((c) => c.project_id === "B")).toEqual([of("B", "b1", 5, "pass")]);
  });

  it("ignores projects it doesn't hold, and drops a check that moves to one", () => {
    expect(takeChanges(onA, [{ id: "c1", row: of("C", "c1", 2) }]).cases).toEqual(onA.cases);
    expect(ids(takeChanges(onA, [{ id: "a1", row: of("C", "a1", 2) }]))).toEqual([]);
  });

  it("loads the others again after the page was refreshed", () => {
    const both = takeSnapshot(onA, "B", [of("B", "b1", 1)]);
    const refreshed = doubtOthers(both, "B");
    expect(refreshed.projects.get("A")).toMatchObject({ ready: true, current: false });
    expect(refreshed.projects.get("B")?.current).toBe(true);
    expect(ids(refreshed)).toEqual(["a1", "b1"]);
  });
});

describe("sortTallies", () => {
  it("puts the most open work first and empty projects last, by name", () => {
    const tally = (name: string, total: number, open: number) => ({
      id: name,
      name,
      status: "active",
      total,
      open,
    });
    const sorted = sortTallies([
      tally("Zoo", 0, 0),
      tally("Done", 5, 0),
      tally("Busy", 9, 7),
      tally("Ape", 0, 0),
    ]);
    expect(sorted.map((t) => t.name)).toEqual(["Busy", "Done", "Ape", "Zoo"]);
  });
});
