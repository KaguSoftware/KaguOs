import { type SessionContext } from "@/lib/data/session";
import type { DebugKind, DebugPriority, DebugState } from "@/lib/types";

export const STATES: DebugState[] = ["open", "in_progress", "done"];

export const PRIORITIES: DebugPriority[] = ["low", "medium", "high", "urgent"];

export const KINDS: DebugKind[] = ["fix", "feature", "audit"];

/**
 * Remove the stored screenshots for these tasks.
 *
 * `debug_task_images.task_id` cascades, so deleting a task drops the ROWS — but
 * a cascade knows nothing about storage, so the OBJECTS would sit in the bucket
 * forever, unreferenced and unbilled-for by anyone watching. Call this BEFORE
 * deleting the tasks, while the paths are still readable. Same shape as the
 * contract-file cleanup in `management.ts`.
 *
 * Best-effort: a storage failure must not block the delete, or a task becomes
 * undeletable because of a leftover file.
 */
export async function purgeTaskImages(
  supabase: SessionContext["supabase"],
  taskIds: string[]
): Promise<void> {
  if (taskIds.length === 0) return;
  const { data } = await supabase
    .from("debug_task_images")
    .select("file_path")
    .in("task_id", taskIds);
  const paths = (data ?? []).map((r) => r.file_path).filter(Boolean);
  if (paths.length > 0) await supabase.storage.from("debug").remove(paths);
}
