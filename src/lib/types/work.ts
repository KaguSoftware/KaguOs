export type ProjectStatus = "planning" | "active" | "paused" | "done";

export type Project = {
  id: string;
  name: string;
  client: string | null;
  status: ProjectStatus;
  sector: string | null;
  type: string | null;
  repo_url: string | null;
  prod_url: string | null;
  notes: string | null;
  /** Optional deadline (date only) — surfaced on active projects. */
  due_on: string | null;
  /**
   * Which set of questions this project's client is asked (0073) — a key into
   * INTAKE_PACKS in lib/intake. Null means the general pack; so does an
   * unrecognised value, since `packFor()` falls back rather than throwing.
   * The one exception is 'none' (NO_PACK): no pack at all, nothing shown to
   * the client — see `hasPack()`.
   */
  intake_pack: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * One client account's access to one project (0072). Created and destroyed by
 * an admin through the service role — the table has no write policy at all, so
 * there is no other path to it.
 */
export type ClientProject = {
  user_id: string;
  project_id: string;
  created_by: string | null;
  created_at: string;
};

export type IdeaStatus = "open" | "promoted" | "archived" | "rejected";

/** Funnel position, independent of status. Set at create ('open'), advanced by
 *  the team, and flipped to 'promoted' automatically on a unanimous upvote. */
export type IdeaStage =
  | "open"
  | "discussing"
  | "accepted"
  | "promoted"
  | "rejected";

export type Idea = {
  id: string;
  title: string;
  body: string | null;
  status: IdeaStatus;
  stage: IdeaStage;
  sector: string | null;
  type: string | null;
  /** People who must unanimously upvote to auto-promote — snapshot at create. */
  required_count: number | null;
  promoted_project_id: string | null;
  /**
   * The project this idea is a suggestion FOR, or null for a company idea
   * (a proposal that could itself become a project). A project-scoped idea
   * never promotes — see the guard in `actions/work/ideas.ts`.
   */
  project_id: string | null;
  created_by: string | null;
  created_at: string;
};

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

export type IdeaComment = {
  id: string;
  idea_id: string;
  body: string;
  created_by: string | null;
  created_at: string;
};

export type ProjectSecret = {
  id: string;
  project_id: string;
  label: string;
  username: string | null;
  secret: string | null;
  url: string | null;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** A login for trying out the app a project builds (0097). Plain text by design. */
export type ProjectTestAccount = {
  id: string;
  project_id: string;
  /** The group it's listed under ("Admin accounts"…); null = uncategorised. */
  category: string | null;
  /** Optional name for this one account: "Main admin". */
  label: string | null;
  username: string | null;
  password: string | null;
  note: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/**
 * Settings for one test-account category (0099): its shared password. Accounts
 * whose own `password` is null use this one.
 */
export type ProjectTestAccountCategory = {
  id: string;
  project_id: string;
  name: string;
  password: string | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** A screenshot of a project's test accounts (0097), e.g. a spreadsheet of them. */
export type ProjectTestAccountImage = {
  id: string;
  project_id: string;
  /** Path within the `test-accounts` bucket: "<project_id>/<uuid>.<ext>". */
  file_path: string;
  width: number | null;
  height: number | null;
  is_demo: boolean;
  created_by: string | null;
  created_at: string;
};
