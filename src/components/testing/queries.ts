/**
 * The board's two reads, shared by the page (server) and the board (browser).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { allRowsOrThrow, rowsOrThrow } from "@/lib/data/query";
import {
  CASE_COLUMNS,
  OPEN_STATUSES,
  type CaseSummary,
  type ProjectTally,
} from "@/components/testing/cases";

/** Every project with its number of checks, counted by the database. */
export async function fetchTallies(
  supabase: SupabaseClient,
  showcase: boolean
): Promise<ProjectTally[]> {
  type Count = { count: number }[];
  const rows = await rowsOrThrow<{
    id: string;
    name: string;
    status: string;
    total: Count;
    open: Count;
  }>(
    supabase
      .from("projects")
      .select("id, name, status, total:test_cases(count), open:test_cases(count)")
      .eq("is_demo", showcase)
      .eq("total.is_demo", showcase)
      .eq("open.is_demo", showcase)
      .in("open.status", OPEN_STATUSES)
      .order("name"),
    "projects"
  );
  return rows.map(({ total, open, ...project }) => ({
    ...project,
    total: total[0]?.count ?? 0,
    open: open[0]?.count ?? 0,
  }));
}

/**
 * One project's checks, without their text, history and screenshots: those load
 * when a row is opened (useCaseDetail). Paged, because one project can hold
 * more than the 1000 rows of one response (see allRowsOrThrow).
 */
export function fetchCases(
  supabase: SupabaseClient,
  projectId: string,
  showcase: boolean
): Promise<CaseSummary[]> {
  return allRowsOrThrow<CaseSummary>(
    (from, to) =>
      supabase
        .from("test_cases")
        .select(CASE_COLUMNS, { count: "exact" })
        .eq("is_demo", showcase)
        .eq("project_id", projectId)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    "test_cases"
  );
}
