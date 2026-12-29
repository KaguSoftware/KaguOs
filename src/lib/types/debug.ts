import type { Row } from "@/lib/db-row";

export type DebugState = DebugTask["state"];

export type DebugPriority = DebugTask["priority"];

/**
 * What sort of work a task is. `audit` is the odd one: its output isn't a
 * working thing, it's a LIST of things that need doing — "sweep the checkout
 * for bugs" finishes by producing tasks, not by fixing anything.
 */
export type DebugKind = DebugTask["kind"];

/**
 * Columns:
 * suggested_for: Admin's soft suggestion of who should take this — does NOT claim it.
 * due_on: Optional deadline (date only).
 * done_at: When it entered 'done' (null otherwise). Drives the 7-day auto-archive.
 * archived_at: When it was auto-archived off the board (null = live).
 * found_by: The audit task that turned this up, if it came from one.
 * is_demo: Showcase-mode row. The board query scopes by this, and so must the realtime
 *   handlers — a channel that ignores it streams real tasks onto the demo board.
 */
export type DebugTask = Row<"debug_tasks">;

/**
 * A screenshot attached to a debug task. Bytes live in the private `debug`
 * bucket; this row is the index. `width`/`height` are the natural size captured
 * at upload so a thumbnail can reserve its box before the signed URL resolves.
 *
 * Columns:
 * file_path: Path within the `debug` bucket: "<task_id>/<uuid>.<ext>".
 */
export type DebugTaskImage = Row<"debug_task_images">;

/**
 * One note on a debug task — the running thread beneath `description`.
 *
 * `description` is the reporter's statement of the problem and is overwritten
 * on every edit. A note is appended and never rewritten by anyone but its
 * author, which is what makes attribution mean something here.
 *
 * Columns:
 * created_by: Null once the author's account is deleted — rendered as "Someone".
 */
export type DebugTaskNote = Row<"debug_task_notes">;

/** An image plus the short-lived signed URL that actually renders it. */
/**
 * A task screenshot with its short-lived signed URLs.
 *
 * TWO urls, deliberately: `url` is the stored original and is what the lightbox
 * and any download must use, `thumbUrl` is the resized copy for the grid box.
 * They are separate because a downscaled screenshot is fine to glance at and
 * useless as evidence — see THUMB_TRANSFORM in lib/debug-images.ts.
 */
export type DebugTaskImageView = DebugTaskImage & {
  url: string;
  thumbUrl: string;
};

/** The structured picks behind a focus item's sentence, so it can be re-edited. */
export type DebugFocusParts = {
  /** "work" = get through the board · "find" = go look for what's NOT on it yet. */
  mode?: "work" | "find";
  /** What to go looking for, in "find" mode. */
  hunt?: string[];
  kinds?: string[];
  states?: string[];
  priorities?: string[];
  order?: string[];
};

/**
 * ONE focus item on the debug board — a set of boards plus their shared
 * qualifiers. SEVERAL items are active at once, so the two axes are both open:
 *   - one item, many boards  → "Pet app and Site — fixes" (one instruction)
 *   - many items             → "Pet app: clear bugs" + "Site: ship features"
 *                              (two different instructions, not smeared into one)
 * `project_ids` empty = the whole board.
 */
export type DebugFocus = Row<"debug_focus", { parts: DebugFocusParts }>;
