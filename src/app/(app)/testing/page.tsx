import type { Metadata } from "next";
import { Suspense } from "react";
import { canAccess, canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { allRowsOrThrow, rowsOrThrow } from "@/lib/data/query";
import { packRows } from "@/lib/pack-rows";
import { PageHeader } from "@/components/shell/page-header";
import { TestingBoard } from "@/components/testing/board";
import { AddChecksAction } from "@/components/testing/add-checks-action";
import { CASE_COLUMNS, type CaseSummary } from "@/components/testing/cases";

export const metadata: Metadata = { title: "Testing" };

export default async function TestingPage() {
  const ctx = await requireSection("testing");

  // The list only: a check's text, history and screenshots load when its row is
  // opened (useCaseDetail), or every refresh would carry all of them.
  const [projects, cases, members] = await Promise.all([
    rowsOrThrow(
      ctx.supabase
        .from("projects")
        .select("id, name, status")
        .eq("is_demo", ctx.showcase)
        .order("name"),
      "projects"
    ),
    // Paged: one project's list can be thousands of checks, past the 1000 rows
    // one response holds (see allRowsOrThrow).
    allRowsOrThrow(
      (from, to) =>
        ctx.supabase
          .from("test_cases")
          .select(CASE_COLUMNS, { count: "exact" })
          .eq("is_demo", ctx.showcase)
          .order("position", { ascending: true })
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      "test_cases"
    ),
    getMembersMap(ctx.supabase),
  ]);

  return (
    <>
      <PageHeader
        title="Kagu Testing"
        description="What's been checked, what works, what doesn't."
        actions={
          canWrite(ctx, "testing") && projects.length > 0 ? <AddChecksAction /> : undefined
        }
      />
      {/* The board reads ?project= to open on a tab (the retest bell links
          there), so it needs a Suspense boundary for useSearchParams. */}
      <Suspense>
        <TestingBoard
          projects={projects}
          packedCases={packRows(cases as CaseSummary[])}
          members={members}
          canEdit={canWrite(ctx, "testing")}
          canSeeDebug={canAccess(ctx, "debug")}
          meId={ctx.userId}
          isAdmin={ctx.isAdmin}
          showcase={ctx.showcase}
        />
      </Suspense>
    </>
  );
}
