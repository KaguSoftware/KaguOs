import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus } from "lucide-react";
import { canAccess, requireSection } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { rowsOrThrow } from "@/lib/data/query";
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

  // Archived tasks (done 7+ days) only reach admins — they're the ones who see
  // the cleanup section. Everyone else gets live tasks only.
  const taskQuery = ctx.supabase
    .from("debug_tasks")
    .select("*")
    .eq("is_demo", ctx.showcase)
    .order("created_at", { ascending: false });
  if (!ctx.isAdmin) taskQuery.is("archived_at", null);

  const [tasks, projects, members, workMemberships, focusRes, images, notes] =
    await Promise.all([
      rowsOrThrow(taskQuery, "debug_tasks"),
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
      rowsOrThrow(
        ctx.supabase
          .from("debug_task_images")
          .select("*")
          .eq("is_demo", ctx.showcase)
          .order("created_at", { ascending: true }),
        "debug_task_images"
      ),
      // Same one-trip rule as the images above: every note on the board in a
      // single query, grouped per task in the client. A per-task fetch on expand
      // would be a round-trip to Tokyo each time you opened a row.
      rowsOrThrow(
        ctx.supabase
          .from("debug_task_notes")
          .select("*")
          .eq("is_demo", ctx.showcase)
          .order("created_at", { ascending: true }),
        "debug_task_notes"
      ),
    ]);

  const focusItems = (focusRes ?? []) as DebugFocus[];

  // Only admins can be the assistant's owner, so nobody else pays for the lookup.
  const urgentMarks = ctx.isAdmin && !ctx.showcase ? await ownerMarksFor("debug_task") : null;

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
        actions={<NavAction href="/debug/new" label="New task" icon={<Plus />} />}
      />
      {/* The board seeds its filters from the query string (shareable views),
          so it reads useSearchParams and needs a Suspense boundary — same as
          the Work page's filter panels. */}
      <Suspense>
        <DebugBoard
          initialTasks={tasks as DebugTask[]}
          projects={projects}
          members={members}
          meId={ctx.userId}
          isAdmin={ctx.isAdmin}
          showcase={ctx.showcase}
          // Messages sits behind the CHAT gate (0052) and is closed in showcase —
          // "Message author" only renders where the jump can actually land.
          canMessage={!ctx.showcase && canAccess(ctx, "chat")}
          urgentMarks={urgentMarks}
          suggestOptions={suggestOptions}
          focusItems={focusItems}
          initialImages={images as DebugTaskImage[]}
          initialNotes={notes as DebugTaskNote[]}
        />
      </Suspense>
    </>
  );
}
