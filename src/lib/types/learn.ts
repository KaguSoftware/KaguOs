export type SprintJoinMode = "assigned" | "open";

export type Sprint = {
  id: string;
  title: string;
  description: string | null;
  /** Sits under the title on a full program; null on an ordinary sprint. */
  tagline: string | null;
  /** The sign-off at the foot of the run. */
  outro: string | null;
  starts_on: string;
  ends_on: string;
  join_mode: SprintJoinMode;
  created_by: string | null;
  created_at: string;
};

export type SprintStageKind = "stage" | "capstone";

/** An ordered leg of a sprint: its own goals, ending in a proof. */
export type SprintStage = {
  id: string;
  sprint_id: string;
  title: string;
  summary: string | null;
  /** The paragraphs behind `summary`, shown once the stage is open. */
  detail: string | null;
  /** The gate in one line — what the milestone list and the closed card show. */
  proof: string | null;
  /** The same gate at length: what to actually do, read before you do it. */
  proof_brief: string | null;
  /** What to hand in, in the imperative. Sits above the hand-in box. */
  proof_submit: string | null;
  kind: SprintStageKind;
  day_from: number | null;
  day_to: number | null;
  hours_low: number | null;
  hours_high: number | null;
  sort_order: number;
  created_at: string;
};

/** What the resource IS, which decides its mark and its verb. */
export type SprintResourceKind = "link" | "video" | "read";

export type SprintResource = {
  id: string;
  sprint_id: string;
  stage_id: string | null;
  /** Non-null = this teaches exactly that goal, and renders numbered under it. */
  goal_id: string | null;
  title: string;
  url: string | null;
  file_path: string | null;
  kind: SprintResourceKind;
  /** Who made it — "IBM Technology", "freeCodeCamp · § goal". */
  source: string | null;
  sort_order: number;
  created_at: string;
};

/**
 * A program's prose blocks — everything it carries that isn't a goal.
 *
 *   rule    — a study rule: label "70 / 30", title "Use it live", body why.
 *   session — one block of the daily session: label "Review", minutes 15.
 *   build   — a line of the capstone timeline: label "D12", body what to do.
 */
export type SprintPracticeKind = "rule" | "session" | "build";

export type SprintPractice = {
  id: string;
  sprint_id: string;
  kind: SprintPracticeKind;
  label: string;
  title: string | null;
  body: string | null;
  /** Only read for 'session' — it drives the proportional day meter. */
  minutes: number | null;
  sort_order: number;
  created_at: string;
};

export type SprintGoal = {
  id: string;
  sprint_id: string;
  stage_id: string | null;
  title: string;
  /** The sentence under the line that says what the line means. */
  detail: string | null;
  is_proof: boolean;
  sort_order: number;
  created_at: string;
};

/** One condition a hand-in has to meet. Read down before you send it. */
export type SprintProofCriterion = {
  id: string;
  stage_id: string;
  body: string;
  sort_order: number;
  created_at: string;
};

/**
 * Where a hand-in stands:
 *
 *   submitted         — handed in, nobody has looked yet (or you just edited it)
 *   accepted          — an admin read it and it holds
 *   changes_requested — an admin read it and said what's missing
 *
 * None of these gate the stage: handing in clears it, review annotates it.
 */
export type ProofStatus = "submitted" | "accepted" | "changes_requested";

/** One person's proof for one stage: some text, a file, or both. */
export type SprintProofSubmission = {
  id: string;
  stage_id: string;
  sprint_id: string;
  user_id: string;
  body: string | null;
  /** Path inside the private `learn` bucket. */
  file_path: string | null;
  /** What the person called the file, for the link's label. */
  file_name: string | null;
  status: ProofStatus;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
};

export type QuestionAudience = "everyone" | "admins";

export type SprintQuestion = {
  id: string;
  sprint_id: string;
  created_by: string | null;
  body: string;
  audience: QuestionAudience;
  created_at: string;
};

export type SprintQuestionReply = {
  id: string;
  question_id: string;
  created_by: string | null;
  body: string;
  created_at: string;
};
