import type { Row } from "@/lib/db-row";

export type SprintJoinMode = Sprint["join_mode"];

/**
 * Columns:
 * tagline: Sits under the title on a full program; null on an ordinary sprint.
 * outro: The sign-off at the foot of the run.
 */
export type Sprint = Row<"sprints">;

export type SprintStageKind = SprintStage["kind"];

/** An ordered leg of a sprint: its own goals, ending in a proof.  *
 * Columns:
 * detail: The paragraphs behind `summary`, shown once the stage is open.
 * proof: The gate in one line — what the milestone list and the closed card show.
 * proof_brief: The same gate at length: what to actually do, read before you do it.
 * proof_submit: What to hand in, in the imperative. Sits above the hand-in box.
 */
export type SprintStage = Row<"sprint_stages">;

/** What the resource IS, which decides its mark and its verb. */
export type SprintResourceKind = SprintResource["kind"];

/**
 * Columns:
 * goal_id: Non-null = this teaches exactly that goal, and renders numbered under it.
 * source: Who made it — "IBM Technology", "freeCodeCamp · § goal".
 */
export type SprintResource = Row<"sprint_resources">;

/**
 * A program's prose blocks — everything it carries that isn't a goal.
 *
 *   rule    — a study rule: label "70 / 30", title "Use it live", body why.
 *   session — one block of the daily session: label "Review", minutes 15.
 *   build   — a line of the capstone timeline: label "D12", body what to do.
 */
export type SprintPracticeKind = SprintPractice["kind"];

/**
 * Columns:
 * minutes: Only read for 'session' — it drives the proportional day meter.
 */
export type SprintPractice = Row<"sprint_practices">;

/**
 * Columns:
 * detail: The sentence under the line that says what the line means.
 */
export type SprintGoal = Row<"sprint_goals">;

/** One condition a hand-in has to meet. Read down before you send it. */
export type SprintProofCriterion = Row<"sprint_proof_criteria">;

/**
 * Where a hand-in stands:
 *
 *   submitted         — handed in, nobody has looked yet (or you just edited it)
 *   accepted          — an admin read it and it holds
 *   changes_requested — an admin read it and said what's missing
 *
 * None of these gate the stage: handing in clears it, review annotates it.
 */
export type ProofStatus = SprintProofSubmission["status"];

/** One person's proof for one stage: some text, a file, or both.  *
 * Columns:
 * file_path: Path inside the private `learn` bucket.
 * file_name: What the person called the file, for the link's label.
 */
export type SprintProofSubmission = Row<"sprint_proof_submissions">;

export type QuestionAudience = SprintQuestion["audience"];

export type SprintQuestion = Row<"sprint_questions">;

export type SprintQuestionReply = Row<"sprint_question_replies">;
