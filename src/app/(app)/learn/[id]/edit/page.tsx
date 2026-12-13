import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/data/session";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  DeleteSprintButton,
  DuplicateSprintButton,
  EditSprintForm,
  GoalsEditor,
  ParticipantsEditor,
  ResourcesEditor,
} from "@/components/learn/sprint-forms";
import { StagesEditor } from "@/components/learn/stages-editor";
import type {
  Sprint,
  SprintGoal,
  SprintProofCriterion,
  SprintResource,
  SprintStage,
} from "@/lib/types";

export const metadata: Metadata = { title: "Edit sprint" };

export default async function EditSprintPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireAdmin();

  const [{ data: sprint }, resources, participants, goals, learnMembers, stages] =
    await Promise.all([
      selectOrThrow(
        ctx.supabase.from("sprints").select("*").eq("id", id).maybeSingle(),
        "sprint"
      ),
      rowsOrThrow(
        ctx.supabase
          .from("sprint_resources")
          .select("*")
          .eq("sprint_id", id)
          .order("created_at"),
        "sprint_resources"
      ),
      rowsOrThrow(
        ctx.supabase.from("sprint_participants").select("user_id").eq("sprint_id", id),
        "sprint_participants"
      ),
      rowsOrThrow(
        ctx.supabase
          .from("sprint_goals")
          .select("*")
          .eq("sprint_id", id)
          .order("sort_order")
          .order("created_at"),
        "sprint_goals"
      ),
      rowsOrThrow(
        ctx.supabase
          .from("section_memberships")
          .select("user_id, profiles(id, full_name, email)")
          .eq("section", "learn"),
        "section_memberships"
      ),
      rowsOrThrow(
        ctx.supabase
          .from("sprint_stages")
          .select("*")
          .eq("sprint_id", id)
          .order("sort_order")
          .order("created_at"),
        "sprint_stages"
      ),
    ]);
  if (!sprint) notFound();

  // Second wave: acceptance conditions hang off stage ids from the first.
  const stageIds = (stages as SprintStage[]).map((s) => s.id);
  const criteria = stageIds.length
    ? await rowsOrThrow(
        ctx.supabase
          .from("sprint_proof_criteria")
          .select("*")
          .in("stage_id", stageIds)
          .order("sort_order")
          .order("created_at"),
        "sprint_proof_criteria"
      )
    : [];

  const people = learnMembers
    .map((m) => {
      const profile = m.profiles as unknown as {
        id: string;
        full_name: string | null;
        email: string;
      } | null;
      return profile
        ? { id: profile.id, name: profile.full_name || profile.email }
        : null;
    })
    .filter((p): p is { id: string; name: string } => p !== null)
    .sort((a, b) => a.name.localeCompare(b.name));

  const participantIds = participants.map((p) => p.user_id);

  return (
    <>
      <Link
        href={`/learn/${id}`}
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink max-md:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        View sprint
        <LinkPending />
      </Link>
      <PageHeader title="Edit sprint" back={`/learn/${id}`} description={(sprint as Sprint).title} />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <Panel>
            <PanelHeader title="Sprint settings" />
            <EditSprintForm sprint={sprint as Sprint} />
          </Panel>
          <Panel>
            <PanelHeader title="Participants" />
            <ParticipantsEditor
              sprintId={id}
              people={people}
              current={participantIds}
            />
          </Panel>
        </div>
        <div className="grid gap-6">
          <Panel>
            <PanelHeader title="Goals" />
            <GoalsEditor sprintId={id} goals={goals as SprintGoal[]} />
          </Panel>
          <Panel>
            <PanelHeader title="Stages" />
            <StagesEditor
              sprintId={id}
              stages={stages as SprintStage[]}
              goals={goals as SprintGoal[]}
              criteria={criteria as SprintProofCriterion[]}
            />
          </Panel>
          <Panel>
            <PanelHeader title="Resources" />
            <ResourcesEditor
              sprintId={id}
              resources={resources as SprintResource[]}
            />
          </Panel>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <DuplicateSprintButton sprintId={id} />
        <DeleteSprintButton sprintId={id} title={(sprint as Sprint).title} />
      </div>
    </>
  );
}
