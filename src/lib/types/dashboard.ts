export type Reminder = {
  id: string;
  scope: "personal" | "team";
  owner_id: string | null;
  text: string;
  done: boolean;
  /** Optional deadline. null = a note to self, which is most of them. */
  due_on: string | null;
  created_by: string | null;
  created_at: string;
};

export type Notification = {
  id: string;
  recipient_id: string;
  actor_id: string | null;
  kind:
    | "debug_task_new"
    // Written by the server alone (lib/system, lib/digest).
    | "weekly_digest"
    | "system_alert"
    | "debug_suggested"
    | "idea_new"
    | "idea_promoted"
    | "idea_comment"
    | "reminder_shared"
    | "learn_question"
    | "learn_answer"
    | "learn_proof"
    | "learn_review"
    | "status_change"
    | "message"
    | "debug_note"
    /** A client pressed Send on their project's input pack (0072). */
    | "client_intake"
    /** The debug task a failed check filed was marked done (0085). */
    | "test_retest"
    /** Agreed (0100): given something, a date in question, a new vote. */
    | "team_given"
    | "team_date"
    | "team_vote";
  title: string;
  href: string | null;
  read_at: string | null;
  created_at: string;
};

/**
 * One note on the dashboard pinboard — a standing "keep this in mind", pinned
 * by an admin and addressed to one or more audiences (0065).
 *
 * `audience` is typed as a plain string rather than AudienceToken: it arrives
 * from the database, which is free to hold a token this build doesn't know yet
 * (a migration ahead of a deploy). The rendering helpers in lib/pinboard.ts
 * narrow it, so an unknown token degrades to "not shown" instead of a crash.
 */
export type PinboardNote = {
  id: string;
  body: string;
  color: string;
  audience: string;
  /**
   * The hand-picked readers, and ONLY when `audience` is 'people' — the check
   * constraint in 0067 forces this empty for every group audience, so it never
   * has to be read alongside a token that would ignore it.
   */
  audience_ids: string[];
  created_by: string | null;
  created_at: string;
  updated_at: string;
};
