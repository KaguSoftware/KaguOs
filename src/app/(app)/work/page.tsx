import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { canAccess, canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { allRowsOrThrow, rowsOrThrow } from "@/lib/data/query";
import { NavAction } from "@/components/shell/page-header";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { TabbedPanels } from "@/components/shell/tabbed-panels";
import { IdeasPanel, ProjectsPanel, type IdeaRow } from "@/components/work/panels";
import type { Project } from "@/lib/types";

export const metadata: Metadata = { title: "Work" };

export default async function WorkPage() {
  const ctx = await requireSection("work");
  const writable = canWrite(ctx, "work");

  const [projects, ideas, members, openTasks] = await Promise.all([
    rowsOrThrow(
      ctx.supabase
        .from("projects")
        .select("*")
        .eq("is_demo", ctx.showcase)
        .order("updated_at", { ascending: false }),
      "projects"
    ),
    rowsOrThrow(
      ctx.supabase
        .from("ideas")
        .select(
          "id, title, status, sector, type, required_count, created_by, created_at, idea_votes(user_id, value), idea_comments(count)"
        )
        .eq("is_demo", ctx.showcase)
        // Company ideas only. A project-scoped idea is a suggestion about work
        // that already exists; showing it here would put it in the queue to
        // BECOME a project, which it can never do (see maybeAutoPromote).
        .is("project_id", null)
        .order("created_at", { ascending: false }),
      "ideas"
    ),
    getMembersMap(ctx.supabase),
    // Just the project of every open task, for the count on each row.
    canAccess(ctx, "debug")
      ? allRowsOrThrow(
          (from, to) =>
            ctx.supabase
              .from("debug_tasks")
              .select("project_id", { count: "exact" })
              .eq("is_demo", ctx.showcase)
              .is("archived_at", null)
              .neq("state", "done")
              .not("project_id", "is", null)
              .order("id")
              .range(from, to),
          "open tasks per project"
        )
      : Promise.resolve([] as { project_id: string | null }[]),
  ]);

  const openTaskCounts: Record<string, number> = {};
  for (const { project_id } of openTasks) {
    if (project_id) openTaskCounts[project_id] = (openTaskCounts[project_id] ?? 0) + 1;
  }

  const netScore = (row: IdeaRow) =>
    row.idea_votes.reduce((sum, v) => sum + v.value, 0);

  const projectRows = projects as Project[];
  const ideaRows = (ideas as IdeaRow[]).sort((a, b) => {
    const openFirst = Number(a.status !== "open") - Number(b.status !== "open");
    return openFirst || netScore(b) - netScore(a);
  });

  return (
    <Suspense>
      <LiveRefresh tables={["projects", "ideas", "debug_tasks"]} />
      <TabbedPanels
        title="Kagu Work"
        phoneTitle="Work"
        description="Projects and new ideas."
        ariaLabel="Work subsections"
        panels={[
          {
            key: "projects",
            label: "Projects",
            // A NavAction is the same small primary button on desktop, and a
            // 44px "+" in the nav bar on a phone.
            actions: writable && (
              <NavAction href="/work/projects/new" label="New project" icon={<Plus />} />
            ),
            content: (
              <ProjectsPanel
                projects={projectRows}
                openTasks={openTaskCounts}
                currentUserId={ctx.userId}
                showClientView={!ctx.showcase}
              />
            ),
          },
          {
            key: "ideas",
            label: "Ideas",
            actions: writable && (
              <NavAction href="/work/ideas/new" label="New idea" icon={<Plus />} />
            ),
            content: (
              <IdeasPanel
                ideas={ideaRows}
                members={members}
                currentUserId={ctx.userId}
              />
            ),
          },
        ]}
      />
    </Suspense>
  );
}
