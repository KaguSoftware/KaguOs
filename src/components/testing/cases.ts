/**
 * The checks as the board holds them. No "use client": the page selects with
 * CASE_COLUMNS on the server.
 */
import { mergeSnapshot, type GoneRows } from "@/lib/merge-snapshot";
import type { TestCase, TestStatus } from "@/lib/types";

/**
 * A check without its long text. The board lists thousands; "How to test" and
 * "Should happen" load with the history when a row is opened.
 */
export type CaseSummary = Omit<TestCase, "steps" | "expected" | "is_demo" | "created_at">;

/** CaseSummary's columns, as one select. */
export const CASE_COLUMNS =
  "id, project_id, area, title, status, position, debug_task_id, last_tested_by, last_tested_at, last_environment, created_by, updated_at";

export type CaseChange = { id: string; row: CaseSummary | null };

/** A realtime row carries every column; keep only what the board lists. */
export function toSummary(row: Record<string, unknown>): CaseSummary {
  return Object.fromEntries(
    CASE_COLUMNS.split(", ").map((column) => [column, row[column] ?? null])
  ) as CaseSummary;
}

/**
 * Apply a burst of realtime changes (row: null is a delete) in one pass. A copy
 * the board already holds in a newer version stays. New checks go last, which
 * is where their position puts them within their project.
 */
export function applyChanges(
  rows: readonly CaseSummary[],
  changes: readonly CaseChange[]
): CaseSummary[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const { id, row } of changes) {
    const held = byId.get(id);
    if (!row) byId.delete(id);
    else if (!held || Date.parse(held.updated_at) <= Date.parse(row.updated_at)) {
      byId.set(id, row);
    }
  }
  return [...byId.values()];
}

/** A project's tab: how many checks it has, and how many still need someone. */
export type ProjectTally = {
  id: string;
  name: string;
  status: string;
  total: number;
  open: number;
};

export const OPEN_STATUSES: TestStatus[] = ["fail", "retest", "untested"];

/**
 * The tabs in order: projects that already have checks first (most open work
 * first), then the rest alphabetically. An empty tab is where you start a list.
 */
export function sortTallies(tallies: readonly ProjectTally[]): ProjectTally[] {
  return [...tallies].sort(
    (a, b) =>
      Number(b.total > 0) - Number(a.total > 0) ||
      b.open - a.open ||
      a.name.localeCompare(b.name)
  );
}

type HeldProject = {
  /** The rows the server last sent for it. */
  snapshot: readonly CaseSummary[];
  /** False while its first load is on the way. */
  ready: boolean;
  /** False once changes may have been missed: load it again when it is opened. */
  current: boolean;
};

/**
 * The checks the board holds: the project it opened on, plus every project
 * opened since, so going back to one is instant.
 */
export type Held = {
  cases: readonly CaseSummary[];
  projects: ReadonlyMap<string, HeldProject>;
  gone: GoneRows;
};

export const NOTHING_HELD: Held = { cases: [], projects: new Map(), gone: new Map() };

/** From here on `projectId`'s changes are kept, so none is lost during its load. */
export function startLoad(held: Held, projectId: string): Held {
  const project = held.projects.get(projectId) ?? { snapshot: [], ready: false };
  return {
    ...held,
    projects: new Map(held.projects).set(projectId, { ...project, current: true }),
  };
}

export function failLoad(held: Held, projectId: string): Held {
  const project = held.projects.get(projectId);
  if (!project) return held;
  return {
    ...held,
    projects: new Map(held.projects).set(projectId, { ...project, current: false }),
  };
}

/** Take in one project's rows as the server has them. */
export function takeSnapshot(
  held: Held,
  projectId: string,
  snapshot: readonly CaseSummary[]
): Held {
  const mine = mergeSnapshot({
    local: held.cases.filter((c) => c.project_id === projectId),
    previous: held.projects.get(projectId)?.snapshot ?? [],
    snapshot,
    version: (row) => row.updated_at,
    gone: held.gone,
  });
  return {
    ...held,
    cases: [...held.cases.filter((c) => c.project_id !== projectId), ...mine],
    projects: new Map(held.projects).set(projectId, { snapshot, ready: true, current: true }),
  };
}

/** The page was sent again, perhaps after a dropped connection: doubt the rest. */
export function doubtOthers(held: Held, projectId: string): Held {
  const projects = new Map(held.projects);
  for (const [id, project] of projects) {
    if (id !== projectId) projects.set(id, { ...project, current: false });
  }
  return { ...held, projects };
}

/** Apply realtime changes, leaving out projects the board doesn't hold. */
export function takeChanges(held: Held, changes: readonly CaseChange[]): Held {
  const deleted = changes.filter((c) => !c.row).map((c) => [c.id, null] as const);
  return {
    ...held,
    cases: applyChanges(
      held.cases,
      changes.map((c) => (c.row && !held.projects.has(c.row.project_id) ? { ...c, row: null } : c))
    ),
    gone: deleted.length ? new Map([...held.gone, ...deleted]) : held.gone,
  };
}
