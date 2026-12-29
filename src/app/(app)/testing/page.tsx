import type { Metadata } from "next";
import { Suspense } from "react";
import { canAccess, canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { packRows } from "@/lib/pack-rows";
import { UUID } from "@/lib/uuid";
import { PageHeader } from "@/components/shell/page-header";
import { TestingBoard } from "@/components/testing/board";
import { AddChecksAction } from "@/components/testing/add-checks-action";
import { sortTallies } from "@/components/testing/cases";
import { fetchCases, fetchTallies } from "@/components/testing/queries";

export const metadata: Metadata = { title: "Testing" };

export default async function TestingPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string | string[] }>;
}) {
  const [ctx, { project }] = await Promise.all([requireSection("testing"), searchParams]);
  const wanted = typeof project === "string" && UUID.test(project) ? project : null;

  // One project's checks: the one in the address, else the first tab, which only
  // the counts can name. The board loads the others as they are opened.
  const [tallies, wantedCases, members] = await Promise.all([
    fetchTallies(ctx.supabase, ctx.showcase),
    wanted ? fetchCases(ctx.supabase, wanted, ctx.showcase) : null,
    getMembersMap(ctx.supabase),
  ]);
  const found = wantedCases && tallies.some((t) => t.id === wanted);
  const projectId = found ? wanted! : (sortTallies(tallies)[0]?.id ?? "");
  const cases = found
    ? wantedCases
    : projectId
      ? await fetchCases(ctx.supabase, projectId, ctx.showcase)
      : [];

  return (
    <>
      <PageHeader
        title="Kagu Testing"
        description="What's been checked, what works, what doesn't."
        actions={
          canWrite(ctx, "testing") && tallies.length > 0 ? <AddChecksAction /> : undefined
        }
      />
      {/* The board reads ?project= to open on a tab (the retest bell links
          there), so it needs a Suspense boundary for useSearchParams. */}
      <Suspense>
        <TestingBoard
          tallies={tallies}
          initialProjectId={projectId}
          packedCases={packRows(cases)}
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
