import type { Row } from "@/lib/db-row";

export type ProjectStatus = Project["status"];

/**
 * Columns:
 * due_on: Optional deadline (date only) — surfaced on active projects.
 * intake_pack: Which set of questions this project's client is asked (0073) — a key into
 *   INTAKE_PACKS in lib/intake. Null means the general pack; so does an unrecognised value,
 *   since `packFor()` falls back rather than throwing. The one exception is 'none' (NO_PACK): no
 *   pack at all, nothing shown to the client — see `hasPack()`.
 */
export type Project = Row<"projects">;

/**
 * One client account's access to one project (0072). Created and destroyed by
 * an admin through the service role — the table has no write policy at all, so
 * there is no other path to it.
 */
export type ClientProject = Row<"client_projects">;

export type IdeaStatus = Idea["status"];

/** Funnel position, independent of status. Set at create ('open'), advanced by
 *  the team, and flipped to 'promoted' automatically on a unanimous upvote. */
export type IdeaStage = Idea["stage"];

/**
 * Columns:
 * required_count: People who must unanimously upvote to auto-promote — snapshot at create.
 * project_id: The project this idea is a suggestion FOR, or null for a company idea (a
 *   proposal that could itself become a project). A project-scoped idea never promotes — see the
 *   guard in `actions/work/ideas.ts`.
 */
export type Idea = Row<"ideas">;

/** One row in a project's ideas list — the idea plus its vote/comment tallies. */
export type ProjectIdeaRow = {
  id: string;
  title: string;
  status: IdeaStatus;
  created_by: string | null;
  created_at: string;
  idea_votes: { user_id: string; value: number }[];
  idea_comments: { count: number }[];
};

export type IdeaComment = Row<"idea_comments">;

export type ProjectSecret = Row<"project_secrets">;

/** A login for trying out the app a project builds (0097). Plain text by design.  *
 * Columns:
 * category: The group it's listed under ("Admin accounts"…); null = uncategorised.
 * label: Optional name for this one account: "Main admin".
 */
export type ProjectTestAccount = Row<"project_test_accounts">;

/**
 * Settings for one test-account category (0099): its shared password. Accounts
 * whose own `password` is null use this one.
 */
export type ProjectTestAccountCategory = Row<"project_test_account_categories">;

/** A screenshot of a project's test accounts (0097), e.g. a spreadsheet of them.  *
 * Columns:
 * file_path: Path within the `test-accounts` bucket: "<project_id>/<uuid>.<ext>".
 */
export type ProjectTestAccountImage = Row<"project_test_account_images">;
