"use server";

import { revalidatePath } from "next/cache";
import { notifyUser } from "@/lib/actions/notify";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionWrite } from "@/lib/actions/guards";

const MAX_NOTE_LEN = 2000;

/**
 * Add a note to a task — the append-only half of a task's story.
 *
 * `description` answers "what's wrong", is written by the reporter, and is
 * overwritten on every edit. This answers "what happened next", and each entry
 * keeps its author. Before this existed, a second person's findings replaced the
 * first person's, with nothing on the task saying who had written either.
 */
export async function addTaskNote(
  taskId: string,
  body: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const clean = body.trim().slice(0, MAX_NOTE_LEN);
  if (!clean) return fail("Write something first.");

  const { error } = await ctx.supabase
    .from("debug_task_notes")
    .insert({ task_id: taskId, body: clean, created_by: ctx.userId });
  if (error) return fail(error);

  // Ping whoever is carrying the task — a note about work you're doing is the
  // one case worth a bell. notifyUser drops the actor, so writing on your own
  // task stays quiet.
  const { data: task } = await ctx.supabase
    .from("debug_tasks")
    .select("assignee_id, title")
    .eq("id", taskId)
    .maybeSingle();
  if (task?.assignee_id) {
    notifyUser(ctx, task.assignee_id, {
      kind: "debug_note",
      title: `${ctx.profile.full_name || "Someone"} noted on “${task.title}”`,
      href: "/debug",
    });
  }

  revalidatePath("/debug");
  return { ok: true, message: "Note added." };
}

/** Edit your OWN note. RLS refuses anyone else's, admins included. */
export async function editTaskNote(
  noteId: string,
  body: string
): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const clean = body.trim().slice(0, MAX_NOTE_LEN);
  if (!clean) return fail("A note can't be empty.");

  const { error } = await ctx.supabase
    .from("debug_task_notes")
    .update({ body: clean })
    .eq("id", noteId);
  if (error) return fail(error);

  revalidatePath("/debug");
  return { ok: true, message: "Note updated." };
}

/** Delete a note — yours, or anyone's if you're an admin (RLS decides). */
export async function deleteTaskNote(noteId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const { error } = await ctx.supabase
    .from("debug_task_notes")
    .delete()
    .eq("id", noteId);
  if (error) return fail(error);

  revalidatePath("/debug");
  return { ok: true, message: "Note deleted." };
}
