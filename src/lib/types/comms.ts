export type ContactKind = "lead" | "client";

export type ContactStatus =
  | "new"
  | "contacted"
  | "negotiating"
  | "won"
  | "lost"
  | "active"
  | "dormant";

export type Contact = {
  id: string;
  name: string;
  company: string | null;
  kind: ContactKind;
  status: ContactStatus;
  email: string | null;
  phone: string | null;
  owner_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type ContactLink = {
  id: string;
  contact_id: string;
  label: string;
  url: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
};

/**
 * An internal meeting record — what happened, who was there, what we decided.
 * The counterpart to `ContactInteraction`, which logs OUTWARD contact.
 */
export type CommsMeeting = {
  id: string;
  title: string;
  /** Date only — the day it happened. Compare with `todayInIstanbul()`. */
  held_on: string;
  /** Profile ids of who attended. */
  attendees: string[];
  /** The one-line "what came of it", shown without expanding. */
  summary: string | null;
  notes: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * A shared scratchpad line — "things to write down in case they come up later".
 * Deliberately thin: a body and a pin, nothing else. Structure is what stops
 * people jotting things down.
 */
export type CommsNote = {
  id: string;
  body: string;
  pinned: boolean;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type InteractionKind = "call" | "email" | "meeting" | "message" | "note";

export type ContactInteraction = {
  id: string;
  contact_id: string;
  happened_on: string;
  kind: InteractionKind;
  summary: string;
  created_by: string | null;
  created_at: string;
};
