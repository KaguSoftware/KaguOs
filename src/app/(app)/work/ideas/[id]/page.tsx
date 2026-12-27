import type { Metadata } from "next";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { MarkUrgentButton } from "@/components/assistant/mark-urgent-button";
import { markFor } from "@/lib/assistant/urgent";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import {
  CommentForm,
  DeleteCommentButton,
  EditableIdeaBody,
  IdeaActions,
  PromoteProgress,
  VoteControl,
} from "@/components/work/idea-bits";
import { formatDate } from "@/lib/utils";
import type { IdeaComment, IdeaStatus } from "@/lib/types";

export const metadata: Metadata = { title: "Idea" };

const STATUS_TONE: Record<IdeaStatus, BadgeTone> = {
  open: "neutral",
  promoted: "green",
  archived: "faint",
  rejected: "danger",
};

export default async function IdeaPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireSection("work");
  const writable = canWrite(ctx, "work");

  const [{ data: idea }, comments, votes, members, urgentMark] = await Promise.all([
    // Gate the idea on the demo/real split — a real idea id is notFound in
    // showcase, so its real comments/votes never render in a client demo.
    selectOrThrow(
      ctx.supabase
        .from("ideas")
        .select("*")
        .eq("id", id)
        .eq("is_demo", ctx.showcase)
        .maybeSingle(),
      "idea"
    ),
    rowsOrThrow(
      ctx.supabase
        .from("idea_comments")
        .select("*")
        .eq("idea_id", id)
        .eq("is_demo", ctx.showcase)
        .order("created_at"),
      "idea_comments"
    ),
    rowsOrThrow(
      ctx.supabase
        .from("idea_votes")
        .select("user_id, value")
        .eq("idea_id", id)
        .eq("is_demo", ctx.showcase),
      "idea_votes"
    ),
    getMembersMap(ctx.supabase),
    // Majed only: "Mark urgent" pushes to his phone when someone else changes the idea.
    ctx.isAdmin && !ctx.showcase ? markFor("idea", id) : undefined,
  ]);
  if (!idea) notFound();

  const voteList = votes;
  const up = voteList.filter((v) => v.value === 1).length;
  const down = voteList.filter((v) => v.value === -1).length;
  const mine = (voteList.find((v) => v.user_id === ctx.userId)?.value ?? 0) as
    | -1
    | 0
    | 1;
  const commentList = comments as IdeaComment[];

  // An idea filed inside a project lives in that project's list, not on Work.
  const listHref = idea.project_id
    ? `/work/projects/${idea.project_id}/ideas`
    : "/work?tab=ideas";

  return (
    <>
      {/* Desktop only: on a phone `back` puts the chevron in the nav bar. */}
      <Link
        href={listHref}
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink max-md:hidden"
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        {idea.project_id ? "Project ideas" : "All ideas"}
        <LinkPending />
      </Link>
      <PageHeader
        text
        back={listHref}
        title={idea.title}
        description={formatDate(idea.created_at)}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {urgentMark !== undefined && <MarkUrgentButton entity="idea" entityId={idea.id} markId={urgentMark} />}
            <fieldset disabled={!writable} className="min-w-0">
              <VoteControl ideaId={idea.id} state={{ mine, up, down }} />
            </fieldset>
          </div>
        }
      />

      <div className="grid max-w-3xl gap-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Badge tone={STATUS_TONE[idea.status as IdeaStatus]}>{idea.status}</Badge>
          {idea.created_by && members[idea.created_by] && (
            <span className="text-[calc(13px*var(--text-scale,1))] text-faint">
              by{" "}
              <span style={{ color: members[idea.created_by].color }}>
                {members[idea.created_by].name}
              </span>
            </span>
          )}
          {idea.status === "promoted" && idea.promoted_project_id && (
            <Link
              href={`/work/projects/${idea.promoted_project_id}`}
              className="pressable text-[calc(13px*var(--text-scale,1))] text-primary-dim underline-offset-2 hover:underline touch:inline-flex touch:min-h-11 touch:items-center"
            >
              View the project it became
              <LinkPending />
            </Link>
          )}
        </div>

        {idea.status === "open" && (
          <div className="max-w-xs">
            <PromoteProgress up={up} down={down} required={idea.required_count} />
          </div>
        )}

        <EditableIdeaBody
          ideaId={idea.id}
          title={idea.title}
          body={idea.body}
          canEdit={
            writable &&
            idea.status !== "promoted" &&
            (ctx.isAdmin || idea.created_by === ctx.userId)
          }
        />

        {writable && (
          <IdeaActions
            ideaId={idea.id}
            title={idea.title}
            status={idea.status as IdeaStatus}
            canPromote={!idea.project_id}
            canDelete={ctx.isAdmin || idea.created_by === ctx.userId}
          />
        )}

        <Panel>
          <PanelHeader title={`Discussion (${commentList.length})`} />
          <div className="space-y-4 p-4">
            {commentList.length === 0 && (
              <p className="text-[calc(13px*var(--text-scale,1))] text-faint">No comments yet. Start the discussion.</p>
            )}
            {commentList.map((comment) => (
              <div key={comment.id} className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-faint">
                    <span
                      style={{
                        color: comment.created_by
                          ? members[comment.created_by]?.color
                          : undefined,
                      }}
                      className="font-medium"
                    >
                      {comment.created_by && members[comment.created_by]
                        ? members[comment.created_by].name
                        : "Someone"}
                    </span>{" "}
                    · {formatDate(comment.created_at)}
                  </p>
                  <p className="mt-1 max-w-[70ch] whitespace-pre-wrap break-words text-sm text-ink">
                    {comment.body}
                  </p>
                </div>
                {writable && (ctx.isAdmin || comment.created_by === ctx.userId) && (
                  <DeleteCommentButton commentId={comment.id} ideaId={idea.id} />
                )}
              </div>
            ))}
            {writable && <CommentForm ideaId={idea.id} />}
          </div>
        </Panel>
      </div>
    </>
  );
}
