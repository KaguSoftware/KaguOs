/**
 * The checks as the board holds them. No "use client": the page selects with
 * CASE_COLUMNS on the server.
 */
import type { TestCase } from "@/lib/types";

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
