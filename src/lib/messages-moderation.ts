/**
 * Chat-moderation constants both sides need. Lives outside the actions file
 * because a `"use server"` module may export only async functions.
 */

/**
 * What a removed message's body becomes (see 0089: removal keeps the row as a
 * record, so the body is replaced rather than the row deleted). Written as a
 * readable sentence so every surface that renders a body as-is — the inbox
 * preview, a reply's quote card — still says something true.
 */
export const REMOVED_BODY = "This message was removed by an admin.";

/** Matches the DB CHECK on message_reports.reason. */
export const MAX_REPORT_REASON = 500;
