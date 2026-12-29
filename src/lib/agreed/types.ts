import type { ProjectStatus } from "@/lib/types";
import type { Row } from "@/lib/db-row";

export type TeamPerson = { id: string; name: string; color: string };

/**
 * Columns:
 * held_on: Date only: compare with todayInIstanbul().
 */
export type TeamMeeting = Omit<Row<"team_meetings">, "comms_meeting_id" | "updated_at">;

export type TeamDecision = Omit<Row<"team_decisions">, "removed_at" | "updated_at">;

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

/**
 * Columns:
 * due_on: The date that counts, also while another one is being suggested.
 */
export type TeamItem = Omit<Row<"team_items">, "removed_at" | "updated_at">;

export type TeamItemEvent = Row<"team_item_events">;

export type TeamProject = {
  id: string;
  name: string;
  status: ProjectStatus;
  ownerId: string;
  goal: TeamItem | null;
  /** Finished goals, newest first. */
  past: TeamItem[];
};
