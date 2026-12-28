import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { canAccess, canWrite, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { allRowsOrThrow, rowsOrThrow } from "@/lib/data/query";
import { packRows } from "@/lib/pack-rows";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { ownerMarksFor } from "@/lib/assistant/urgent";
import { DebugBoard } from "@/components/debug/board";
import { LiveRefresh } from "@/components/shell/live-refresh";
import type {
  DebugFocus,
  DebugTask,
  DebugTaskImage,
  DebugTaskNote,
} from "@/lib/types";

export const metadata: Metadata = { title: "Debug" };

export default async function DebugPage() {
  const ctx = await requireSection("debug");
  const canEdit = canWrite(ctx, "debug");

  const [tasks, projects, members, workMemberships, focusRes, images, notes, urgentMarks] =
    await Promise.all([
      // Tasks, images and notes are paged: each can outgrow the 1000 rows one
      // response holds (see allRowsOrThrow).
      allRowsOrThrow((from, to) => {
        const query = ctx.supabase
          .from("debug_tasks")
          .select("*", { count: "exact" })
          .eq("is_demo", ctx.showcase)
          .order("created_at", { ascending: false })
          .order("id", { ascending: true })
          .range(from, to);
        // Archived tasks (done 7+ days) only reach admins — they're the ones who
        // see the cleanup section. Everyone else gets live tasks only.
        return ctx.isAdmin ? query : query.is("archived_at", null);
      }, "debug_tasks"),
      rowsOrThrow(
        ctx.supabase
          .from("projects")
          .select("id, name, debug_position")
          .eq("is_demo", ctx.showcase)
          .order("name"),
        "projects"
      ),
      getMembersMap(ctx.supabase),
      // Anyone on the WORK team can (re)set the "suggest for" nudge from the
      // inline edit (Parsa, 2026-07-23 — was admin-only). Suggestions still
      // TARGET work members only, same roster as the create page.
      canAccess(ctx, "work")
        ? rowsOrThrow(
            ctx.supabase
              .from("section_memberships")
              .select("user_id")
              .eq("section", "work"),
            "section_memberships"
          )
        : Promise.resolve([] as { user_id: string }[]),
      // Showcase mode never surfaces the real board's focus — same rule the
      // dashboard announcement follows. SEVERAL items can be active at once
      // (one per board), hand-ranked; the banner renders them in that order.
      // Stays `null` when gated: that's "not applicable", not a failure.
      ctx.showcase
        ? null
        : rowsOrThrow(
            ctx.supabase
              .from("debug_focus")
              .select("*")
              .eq("active", true)
              .order("rank", { ascending: true })
              .order("created_at", { ascending: true }),
            "debug_focus"
          ),
      // Every screenshot on the board in one trip, grouped per task below. A
      // per-row fetch would be one round-trip per expanded task against a Tokyo
      // db; this rides the existing wave and costs nothing extra.
      allRowsOrThrow(
        (from, to) =>
          ctx.supabase
            .from("debug_task_images")
            .select("*", { count: "exact" })
            .eq("is_demo", ctx.showcase)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        "debug_task_images"
      ),
      // Same one-trip rule as the images above: every note on the board in a
      // single query, grouped per task in the client. A per-task fetch on expand
      // would be a round-trip to Tokyo each time you opened a row.
      allRowsOrThrow(
        (from, to) =>
          ctx.supabase
            .from("debug_task_notes")
            .select("*", { count: "exact" })
            .eq("is_demo", ctx.showcase)
            .order("created_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        "debug_task_notes"
      ),
      // Only admins can be the assistant's owner, so nobody else pays for the lookup.
      ctx.isAdmin && !ctx.showcase ? ownerMarksFor("debug_task") : null,
    ]);

  // Archived tasks' pictures and notes don't travel to someone who can't see
  // those tasks.
  const taskIds = new Set((tasks as DebugTask[]).map((t) => t.id));
  const shownImages = (images as DebugTaskImage[]).filter((i) => taskIds.has(i.task_id));
  const shownNotes = (notes as DebugTaskNote[]).filter((n) => taskIds.has(n.task_id));

  // The archived list shows a title, project and date. It only ever grows, so
  // its descriptions stay here; reopening a task streams the whole row.
  const boardTasks = (tasks as DebugTask[]).map((t) =>
    t.archived_at ? { ...t, description: null } : t
  );

  const focusItems = (focusRes ?? []) as DebugFocus[];

  const suggestOptions = canAccess(ctx, "work")
    ? workMemberships
        .map((m) => ({ value: m.user_id, label: members[m.user_id]?.name }))
        .filter((o): o is { value: string; label: string } => Boolean(o.label))
        .sort((a, b) => a.label.localeCompare(b.label))
    : [];

  return (
    <>
      {/* Tasks stream through the board's own channel; this is just the focus
          banner, which is server-rendered and so needs a re-pull. */}
      <LiveRefresh tables={["debug_focus"]} />
      <PageHeader
        title="Kagu Debug"
        phoneTitle="Debug"
        description="See what's left, claim what you want."
        // On a phone "New task" is the nav bar's "+"; on desktop it renders
        // exactly as the small LinkButton it used to be.
        actions={
          canEdit ? <NavAction href="/debug/new" label="New task" icon={<Plus />} /> : undefined
        }
      />
      {/* The board seeds its filters from the query string (shareable views),
          so it reads useSearchParams and needs a Suspense boundary — same as
          the Work page's filter panels. */}
      <Suspense>
        <DebugBoard
          packedTasks={packRows(boardTasks)}
          projects={projects}
          members={members}
          meId={ctx.userId}
          isAdmin={ctx.isAdmin}
          canEdit={canEdit}
          showcase={ctx.showcase}
          // Messages sits behind the CHAT gate (0052) and is closed in showcase —
          // "Message author" only renders where the jump can actually land.
          canMessage={!ctx.showcase && canAccess(ctx, "chat")}
          urgentMarks={urgentMarks}
          suggestOptions={suggestOptions}
          focusItems={focusItems}
          packedImages={packRows(shownImages)}
          packedNotes={packRows(shownNotes)}
        />
      </Suspense>
    </>
  );
}
