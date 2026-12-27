import type { ProjectStatus } from "@/lib/types";

export type TeamPerson = { id: string; name: string; color: string };

export type TeamMeeting = {
  id: string;
  title: string;
  /** Date only: compare with todayInIstanbul(). */
  held_on: string;
  attendees: string[];
  notes: string | null;
  closed_at: string | null;
  created_by: string | null;
  created_at: string;
};

export type TeamDecision = {
  id: string;
  meeting_id: string | null;
  body: string;
  reason: string | null;
  decided_on: string;
  replaces_id: string | null;
  poll_id: string | null;
  created_by: string | null;
  created_at: string;
};

export type TeamPollOption = { id: string; label: string; position: number };
export type TeamPollVote = { user_id: string; option_id: string };
export type TeamPoll = {
  id: string;
  meeting_id: string | null;
  question: string;
  closed_at: string | null;
  created_by: string | null;
  created_at: string;
  options: TeamPollOption[];
  votes: TeamPollVote[];
  /** The result is already on record as a decision. */
  saved: boolean;
};

/** waiting = no answer yet · confirmed = said yes · suggested = asked for another date. */
export type TeamReply = "waiting" | "confirmed" | "suggested";

export type TeamItem = {
  id: string;
  kind: "todo" | "goal";
  title: string;
  done_when: string | null;
  owner_id: string;
  given_by: string | null;
  /** The date that counts, also while another one is being suggested. */
  due_on: string;
  reply: TeamReply;
  suggested_on: string | null;
  suggested_note: string | null;
  project_id: string | null;
  meeting_id: string | null;
  done_at: string | null;
  created_at: string;
};

export type TeamItemEvent = {
  id: number;
  item_id: string;
  actor_id: string | null;
  kind:
    | "given" | "confirmed" | "suggested" | "accepted" | "kept"
    | "moved" | "done" | "reopened" | "removed";
  from_on: string | null;
  to_on: string | null;
  created_at: string;
};

export type TeamProject = {
  id: string;
  name: string;
  status: ProjectStatus;
  ownerId: string;
  goal: TeamItem | null;
  /** Finished goals, newest first. */
  past: TeamItem[];
};
