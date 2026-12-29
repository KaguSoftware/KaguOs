import type { Row } from "@/lib/db-row";

/**
 * Columns:
 * due_on: Optional deadline. null = a note to self, which is most of them.
 */
export type Reminder = Row<"reminders">;

export type Notification = Row<"notifications">;

/**
 * One note on the dashboard pinboard — a standing "keep this in mind", pinned
 * by an admin and addressed to one or more audiences (0065).
 *
 * `audience` is typed as a plain string rather than AudienceToken: it arrives
 * from the database, which is free to hold a token this build doesn't know yet
 * (a migration ahead of a deploy). The rendering helpers in lib/pinboard.ts
 * narrow it, so an unknown token degrades to "not shown" instead of a crash.
 *
 * Columns:
 * audience_ids: The hand-picked readers, and ONLY when `audience` is 'people' — the check
 *   constraint in 0067 forces this empty for every group audience, so it never has to be read
 *   alongside a token that would ignore it.
 */
export type PinboardNote = Row<"pinboard_notes", { audience: string }>;
