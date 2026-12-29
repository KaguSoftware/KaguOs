import type { Row } from "@/lib/db-row";

export type ContactKind = Contact["kind"];

export type ContactStatus = Contact["status"];

export type Contact = Row<"contacts">;

export type ContactLink = Row<"contact_links">;

/**
 * An internal meeting record — what happened, who was there, what we decided.
 * The counterpart to `ContactInteraction`, which logs OUTWARD contact.
 *
 * Columns:
 * held_on: Date only — the day it happened. Compare with `todayInIstanbul()`.
 * attendees: Profile ids of who attended.
 * summary: The one-line "what came of it", shown without expanding.
 */
export type CommsMeeting = Row<"comms_meetings">;

/**
 * A shared scratchpad line — "things to write down in case they come up later".
 * Deliberately thin: a body and a pin, nothing else. Structure is what stops
 * people jotting things down.
 */
export type CommsNote = Row<"comms_notes">;

export type InteractionKind = ContactInteraction["kind"];

export type ContactInteraction = Row<"contact_interactions">;
