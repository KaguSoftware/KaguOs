import "server-only";
import type { SessionContext } from "@/lib/data/session";
import { isTeamMember } from "@/lib/agreed/access";
import { getMembersMap } from "@/lib/data/members";
import { allRowsOrThrow, rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import type {
  TeamDecision,
  TeamItem,
  TeamItemEvent,
  TeamMeeting,
  TeamPerson,
  TeamPoll,
  TeamPollOption,
  TeamPollVote,
  TeamProject,
} from "@/lib/agreed/types";
import type { Project } from "@/lib/types";

const ITEM =
  "id,kind,title,done_when,owner_id,given_by,due_on,reply,suggested_on,suggested_note,project_id,meeting_id,done_at,created_at";
const DECISION = "id,meeting_id,body,reason,decided_on,replaces_id,poll_id,created_by,created_at";
const MEETING = "id,title,held_on,attendees,notes,closed_at,created_by,created_at";
// Votes are nested under their option: team_poll_votes has no foreign key to
// team_polls, only (poll_id, option_id) to the option, and PostgREST refuses
// (PGRST200) an embed it has no key for.
const POLL =
  "id,meeting_id,question,closed_at,created_by,created_at,team_poll_options(id,label,position,team_poll_votes(user_id,option_id)),team_decisions(id)";

type Db = SessionContext["supabase"];

/** The five, in their fixed order, with the names and colours used app-wide. */
export async function getPeople(ctx: SessionContext): Promise<TeamPerson[]> {
  const [rows, members] = await Promise.all([
    rowsOrThrow(ctx.supabase.from("team_members").select("user_id").order("position"), "team_members"),
    getMembersMap(ctx.supabase),
  ]);
  return rows.map((r) => ({
    id: r.user_id as string,
    name: members[r.user_id]?.name ?? "Former member",
    color: members[r.user_id]?.color ?? "var(--muted)",
  }));
}

export async function getItems(
  db: Db,
  opts: { open?: boolean; meetingId?: string; doneSince?: string } = {}
): Promise<TeamItem[]> {
  return allRowsOrThrow((from, to) => {
    let q = db.from("team_items").select(ITEM, { count: "exact" }).is("removed_at", null);
    if (opts.meetingId) q = q.eq("meeting_id", opts.meetingId);
    if (opts.open) q = q.is("done_at", null);
    if (opts.doneSince) q = q.or(`done_at.is.null,done_at.gte.${opts.doneSince}`);
    return q.order("due_on").order("id").range(from, to);
  }, "team_items") as Promise<TeamItem[]>;
}

export async function getDecisions(db: Db): Promise<TeamDecision[]> {
  return allRowsOrThrow(
    (from, to) =>
      db
        .from("team_decisions")
        .select(DECISION, { count: "exact" })
        .is("removed_at", null)
        .order("decided_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    "team_decisions"
  ) as Promise<TeamDecision[]>;
}

export async function getMeetings(db: Db): Promise<TeamMeeting[]> {
  return allRowsOrThrow(
    (from, to) =>
      db
        .from("team_meetings")
        .select(MEETING, { count: "exact" })
        .order("held_on", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    "team_meetings"
  ) as Promise<TeamMeeting[]>;
}

export async function getMeeting(db: Db, id: string): Promise<TeamMeeting | null> {
  const { data } = await selectOrThrow(
    db.from("team_meetings").select(MEETING).eq("id", id).maybeSingle(),
    "team_meeting"
  );
  return data as TeamMeeting | null;
}

type PollRow = Omit<TeamPoll, "options" | "votes" | "saved"> & {
  team_poll_options: (TeamPollOption & { team_poll_votes: TeamPollVote[] })[];
  // One-to-one (poll_id is unique), so PostgREST returns an object or null.
  team_decisions: { id: string } | { id: string }[] | null;
};

export async function getPolls(
  db: Db,
  opts: { open?: boolean; meetingId?: string } = {}
): Promise<TeamPoll[]> {
  let q = db.from("team_polls").select(POLL).is("removed_at", null);
  if (opts.meetingId) q = q.eq("meeting_id", opts.meetingId);
  if (opts.open) q = q.is("closed_at", null);
  const rows = (await rowsOrThrow(q.order("created_at"), "team_polls")) as unknown as PollRow[];
  return rows.map(({ team_poll_options, team_decisions, ...p }) => ({
    ...p,
    options: team_poll_options.map(({ id, label, position }) => ({ id, label, position })),
    votes: team_poll_options.flatMap((o) => o.team_poll_votes),
    saved: Array.isArray(team_decisions) ? team_decisions.length > 0 : team_decisions !== null,
  }));
}

export async function getEvents(db: Db, itemIds: string[]): Promise<TeamItemEvent[]> {
  if (itemIds.length === 0) return [];
  return (await rowsOrThrow(
    db
      .from("team_item_events")
      .select("id,item_id,actor_id,kind,from_on,to_on,created_at")
      .in("item_id", itemIds)
      .order("id"),
    "team_item_events"
  )) as TeamItemEvent[];
}

/** Owned projects, plus the Work projects nobody owns yet (to pick from). */
export async function getProjects(
  db: Db
): Promise<{ owned: TeamProject[]; free: { id: string; name: string }[] }> {
  const [projects, owners, goals] = await Promise.all([
    rowsOrThrow(
      db.from("projects").select("id,name,status").eq("is_demo", false).order("name"),
      "projects"
    ),
    rowsOrThrow(db.from("team_projects").select("project_id,owner_id"), "team_projects"),
    rowsOrThrow(
      db
        .from("team_items")
        .select(ITEM)
        .eq("kind", "goal")
        .is("removed_at", null)
        .order("done_at", { ascending: false, nullsFirst: true }),
      "team goals"
    ),
  ]);
  const ownerOf = new Map(owners.map((o) => [o.project_id as string, o.owner_id as string]));
  const all = projects as Pick<Project, "id" | "name" | "status">[];
  return {
    owned: all
      .filter((p) => ownerOf.has(p.id))
      .map((p) => {
        const mine = (goals as TeamItem[]).filter((g) => g.project_id === p.id);
        return {
          ...p,
          ownerId: ownerOf.get(p.id)!,
          goal: mine.find((g) => !g.done_at) ?? null,
          past: mine.filter((g) => g.done_at),
        };
      }),
    free: all.filter((p) => !ownerOf.has(p.id) && p.status !== "done").map(({ id, name }) => ({ id, name })),
  };
}

export async function getSeenAt(ctx: SessionContext): Promise<string | null> {
  const { data } = await selectOrThrow(
    ctx.supabase.from("team_seen").select("seen_at").eq("user_id", ctx.userId).maybeSingle(),
    "team_seen"
  );
  return (data?.seen_at as string | undefined) ?? null;
}

/** The dashboard's two numbers. Null when 0100 isn't there or it isn't for you. */
export async function getAttention(ctx: SessionContext, today: string) {
  const mine = () =>
    ctx.supabase
      .from("team_items")
      .select("id", { count: "exact", head: true })
      .is("removed_at", null)
      .is("done_at", null);
  const [late, yes, settle] = await Promise.all([
    selectOrThrow(mine().eq("owner_id", ctx.userId).lt("due_on", today), "agreed late"),
    selectOrThrow(mine().eq("owner_id", ctx.userId).eq("reply", "waiting"), "agreed waiting"),
    selectOrThrow(mine().eq("given_by", ctx.userId).eq("reply", "suggested"), "agreed to settle"),
  ]);
  return { late: late.count ?? 0, answer: (yes.count ?? 0) + (settle.count ?? 0) };
}

/** One Work project's owner and next goal. Null for anyone outside the team. */
export async function getProjectGoal(ctx: SessionContext, projectId: string) {
  if (!(await isTeamMember(ctx))) return null;
  const [owner, goal, members] = await Promise.all([
    selectOrThrow(
      ctx.supabase.from("team_projects").select("owner_id").eq("project_id", projectId).maybeSingle(),
      "team_project"
    ),
    selectOrThrow(
      ctx.supabase
        .from("team_items")
        .select("title,due_on,done_at")
        .eq("kind", "goal")
        .eq("project_id", projectId)
        .is("removed_at", null)
        .is("done_at", null)
        .maybeSingle(),
      "team goal"
    ),
    getMembersMap(ctx.supabase),
  ]);
  return {
    owner: owner.data ? (members[owner.data.owner_id as string]?.name ?? "Former member") : null,
    goal: goal.data as Pick<TeamItem, "title" | "due_on" | "done_at"> | null,
  };
}
