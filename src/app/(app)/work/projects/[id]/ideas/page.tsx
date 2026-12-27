import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { ProjectIdeas } from "@/components/work/project-ideas";
import type { ProjectIdeaRow } from "@/lib/types";

export const metadata: Metadata = { title: "Project ideas" };

export default async function ProjectIdeasPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSection("work");

  // One wave. The ideas query filters on the URL id and doesn't need the
  // project row first, so awaiting it separately would cost a round-trip for
  // nothing — same reasoning as the project detail page.
  const [{ data: project }, ideas, members] = await Promise.all([
    selectOrThrow(
      ctx.supabase
        .from("projects")
        .select("id, name")
        .eq("id", id)
        .eq("is_demo", ctx.showcase)
        .maybeSingle(),
      "project"
    ),
    rowsOrThrow(
      ctx.supabase
        .from("ideas")
        .select(
          "id, title, status, created_by, created_at, idea_votes(user_id, value), idea_comments(count)"
        )
        .eq("project_id", id)
        .eq("is_demo", ctx.showcase)
        .order("created_at", { ascending: false }),
      "project ideas"
    ),
    getMembersMap(ctx.supabase),
  ]);
  if (!project) notFound();

  return (
    <>
      <LiveRefresh tables={["ideas", "idea_votes"]} />
      {/* Desktop only: on a phone `back` puts the chevron in the nav bar. */}
      <Link
        href={`/work/projects/${id}`}
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink max-md:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        {project.name}
        <LinkPending />
      </Link>
      <PageHeader
        title="Ideas"
        back={`/work/projects/${id}`}
        description={`Suggestions for ${project.name}: features, names, anything worth changing.`}
        actions={
          <NavAction
            href={`/work/projects/${id}/ideas/new`}
            label="New idea"
            icon={<Plus aria-hidden />}
          />
        }
      />

      <div className="max-w-3xl">
        <ProjectIdeas
          projectId={id}
          ideas={ideas as ProjectIdeaRow[]}
          members={members}
          currentUserId={ctx.userId}
        />
      </div>
    </>
  );
}
