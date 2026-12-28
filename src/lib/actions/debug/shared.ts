import { type SessionContext } from "@/lib/data/session";
import type { DebugKind, DebugPriority, DebugState } from "@/lib/types";

export const STATES: DebugState[] = ["open", "in_progress", "done"];

export const PRIORITIES: DebugPriority[] = ["low", "medium", "high", "urgent"];

export const KINDS: DebugKind[] = ["fix", "feature", "audit"];

/**
 * Delete tasks, then the screenshots they owned. In that order: RLS drops a row
 * this person may not delete without an error, so only the returned ids prove a
 * task is gone and its files are safe to remove. The row cascade takes the image
 * ROWS with it, so their paths are read first.
 *
 * The files are best-effort: a leftover object must not fail a finished delete.
 */
export async function deleteWithImages(
  supabase: SessionContext["supabase"],
  taskIds: string[]
): Promise<{ deleted: number; error: string | null }> {
  const { data: images } = await supabase
    .from("debug_task_images")
    .select("task_id, file_path")
    .in("task_id", taskIds);

  const { data, error } = await supabase
    .from("debug_tasks")
    .delete()
    .in("id", taskIds)
    .select("id");
  if (error) return { deleted: 0, error: error.message };

  const gone = new Set(data.map((t) => t.id as string));
  const paths = (images ?? []).filter((i) => gone.has(i.task_id)).map((i) => i.file_path);
  if (paths.length > 0) await supabase.storage.from("debug").remove(paths);
  return { deleted: gone.size, error: null };
}
