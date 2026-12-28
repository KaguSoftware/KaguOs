"use server";

import { revalidatePath } from "next/cache";
import { MAX_IMAGES_PER_TASK } from "@/lib/debug-images";
import { fail, type ActionResult } from "@/lib/action-result";
import { sectionWrite } from "@/lib/actions/guards";

// ---- Screenshots -----------------------------------------------------------

/**
 * Record an already-uploaded screenshot. The BYTES go browser → private bucket
 * (same path as learn's sprint files); this only writes the index row, so a
 * large upload never travels through a server action.
 *
 * The cap is enforced here rather than only in the UI: the client already
 * counts, but a second tab could push a seventh past it.
 */
export async function addTaskImage(input: {
  taskId: string;
  filePath: string;
  width: number | null;
  height: number | null;
  /**
   * Skip the path revalidation. The create form attaches images in a loop and
   * then navigates to /debug, so revalidating once per image would do the same
   * work up to six times for a page that's about to be refetched anyway.
   */
  skipRevalidate?: boolean;
}): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const { count } = await ctx.supabase
    .from("debug_task_images")
    .select("id", { count: "exact", head: true })
    .eq("task_id", input.taskId);
  if ((count ?? 0) >= MAX_IMAGES_PER_TASK) {
    // Undo the upload — otherwise the bytes sit in the bucket with no row
    // pointing at them, which nothing would ever clean up.
    await ctx.supabase.storage.from("debug").remove([input.filePath]);
    return fail(`That task already has ${MAX_IMAGES_PER_TASK} images.`);
  }

  const { data: created, error } = await ctx.supabase
    .from("debug_task_images")
    .insert({
      task_id: input.taskId,
      file_path: input.filePath,
      width: input.width,
      height: input.height,
      is_demo: ctx.showcase,
      created_by: ctx.userId,
    })
    .select("id")
    .single();
  if (error) {
    await ctx.supabase.storage.from("debug").remove([input.filePath]);
    return fail(error);
  }

  if (!input.skipRevalidate) revalidatePath("/debug");
  return { ok: true, message: "Image attached.", id: created.id as string };
}

/** Delete one screenshot — the row AND the stored object, never just one. */
export async function deleteTaskImage(imageId: string): Promise<ActionResult> {
  const { stop, ctx } = await sectionWrite("debug");
  if (stop) return stop;

  const { data: removed, error } = await ctx.supabase
    .from("debug_task_images")
    .delete()
    .eq("id", imageId)
    .select("file_path");
  if (error) return fail(error);
  // RLS refuses by matching nothing, not with an error. The storage policy is
  // looser than the row's, so going on here would destroy a teammate's file and
  // leave its row behind.
  if (!removed || removed.length === 0) {
    return fail("Only whoever added that image (or an admin) can remove it.");
  }

  await ctx.supabase.storage.from("debug").remove(removed.map((r) => r.file_path));

  revalidatePath("/debug");
  return { ok: true, message: "Image removed." };
}
