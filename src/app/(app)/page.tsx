import { HIDDEN_SECTIONS } from "@/lib/nav-groups";
import type { CSSProperties } from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { ArrowUpRight, Plus } from "lucide-react";
import { getSessionContext, canAccess, canWrite } from "@/lib/data/session";
import { getAudienceRoster, getMembersMap } from "@/lib/data/members";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { isTeamMember } from "@/lib/agreed/access";
import { isFinanceMember } from "@/lib/fin/access";
import { getAttention } from "@/lib/agreed/data";
import { getActivity } from "@/lib/data/activity";
import { PageHeader } from "@/components/shell/page-header";
import { istanbulGreeting } from "@/lib/greeting";
import { Reminders } from "@/components/shell/reminders";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { ActivityFeed } from "@/components/shell/activity-feed";
import { Pinboard } from "@/components/shell/pinboard";
import { MyTasks, type MyTask } from "@/components/shell/my-tasks";
import { PrefetchHeavy } from "@/components/shell/prefetch-heavy";
import { ShowcaseToggle } from "@/components/shell/showcase";
import { addDays, cn, todayInIstanbul } from "@/lib/utils";
import { accentForSection, accentMix, accentVar } from "@/lib/section-accent";
import {
  SECTION_LABELS,
  type PinboardNote,
  type Reminder,
  type Section,
} from "@/lib/types";

/**
 * One section's numbers, as NUMBERS.
 *
 * This replaced six identical cards, each title + blurb + stat + arrow. Two
 * problems with those: they were navigation the sidebar already provides, and
 * "identical icon-card grids" is named in both DESIGN.md's bans and PRODUCT.md's
 * anti-references. The blurbs ("Projects and the ideas board") were filler, and
 * the stats — the only real content — were sentences like "12 open · 3 yours",
 * which don't scan. Values are separated from their labels so they can be
 * right-sized and read as data.
 */
type SectionStat = {
  section: Section;
  href: string;
  figures: { value: string; label: string }[];
};
type QuickAction = { label: string; href: string };

export default async function DashboardPage() {
  const ctx = await getSessionContext();
  const firstName = ctx.profile.full_name?.split(" ")[0] ?? ctx.profile.email;

  // ONE parallel wave for the whole dashboard. Every stat below is independent,
  // so each section's queries are built as a thunk and fired together with the
  // activity/members/reminders batch. Fetching these in section-by-section
  // waves costs one full network round-trip PER SECTION (~305ms each against
  // the Tokyo db) — serial, that's ~2s of dead air before anything renders.
  // Fired at once, the whole page costs about one round-trip. Keep it that way:
  // any new stat belongs INSIDE this wave, never in an await above it.
  // `.is("archived_at", null)` on BOTH: the board hides archived tasks, so
  // counting them here made the dashboard claim work that isn't on the board —
  // and the header says it out loud ("You have 3 debug tasks on your plate").
  // Filtering on state can't catch them, because an archived task IS done.
  const debugStats = canAccess(ctx, "debug")
    ? Promise.all([
        selectOrThrow(
          ctx.supabase
            .from("debug_tasks")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .is("archived_at", null)
            .eq("state", "open"),
          "debug open count"
        ),
        // Your own, most urgent first: the count for the header line and the
        // rows for "Your tasks".
        selectOrThrow(
          ctx.supabase
            .from("debug_tasks")
            .select("id, title, state, due_on, projects(name)", { count: "exact" })
            .eq("is_demo", ctx.showcase)
            .is("archived_at", null)
            .eq("assignee_id", ctx.userId)
            .neq("state", "done")
            .order("due_on", { ascending: true, nullsFirst: false })
            .order("created_at", { ascending: true })
            .limit(5),
          "my debug tasks"
        ),
      ])
    : null;

  // The "needs you" strip. Same wave as everything else — these are counts on
  // an already-indexed table, and PRODUCT.md's first principle is that the
  // screen answers "what needs my attention?" before anything else, so they
  // can't sit behind a second round-trip.
  const attentionStats = canAccess(ctx, "debug")
    ? Promise.all([
        // Overdue: claimed by you, not done, deadline already passed.
        selectOrThrow(
          ctx.supabase
            .from("debug_tasks")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .is("archived_at", null)
            .eq("assignee_id", ctx.userId)
            .neq("state", "done")
            .lt("due_on", todayInIstanbul()),
          "overdue count"
        ),
        // Suggested for you and still unclaimed — the nudge only counts while
        // nobody has taken it, matching how the board renders it.
        selectOrThrow(
          ctx.supabase
            .from("debug_tasks")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .is("archived_at", null)
            .eq("suggested_for", ctx.userId)
            .is("assignee_id", null)
            .neq("state", "done"),
          "suggested count"
        ),
      ])
    : null;

  // ---- the rest of "Needs you" ----
  // The strip used to answer the attention question for DEBUG ONLY, while
  // PRODUCT.md's first principle is that every screen answers "what needs my
  // attention?" first. These three widen it. All ride the SAME wave — see the
  // rule at the top of this file; a second wave costs a full round-trip.

  // Learn: goals you haven't ticked in the sprint running RIGHT NOW.
  // ⚠️ Not "goals due" — `sprint_goals` has no due date (it's ordered, not
  // scheduled). The sprint's own ends_on supplies the urgency instead.
  const learnAttention = canAccess(ctx, "learn")
    ? (async () => {
        const today = todayInIstanbul();
        // Only sprints you joined: nobody else can tick their goals (0053).
        const sprints = await rowsOrThrow(
          ctx.supabase
            .from("sprints")
            .select("id, sprint_participants!inner(user_id)")
            .eq("sprint_participants.user_id", ctx.userId)
            .eq("is_demo", ctx.showcase)
            .lte("starts_on", today)
            .gte("ends_on", today)
            .order("ends_on", { ascending: true }),
          "my active sprints"
        );
        if (sprints.length === 0) return null;
        const [goals, mine] = await Promise.all([
          rowsOrThrow(
            ctx.supabase
              .from("sprint_goals")
              .select("id, sprint_id")
              .in("sprint_id", sprints.map((s) => s.id))
              .eq("is_demo", ctx.showcase),
            "sprint goals"
          ),
          rowsOrThrow(
            ctx.supabase
              .from("sprint_goal_progress")
              .select("goal_id")
              .eq("user_id", ctx.userId),
            "my goal progress"
          ),
        ]);
        const ticked = new Set(mine.map((m) => m.goal_id));
        // The one ending soonest that still has something to tick.
        for (const { id } of sprints) {
          const left = goals.filter((g) => g.sprint_id === id && !ticked.has(g.id)).length;
          if (left > 0) return { sprintId: id, left };
        }
        return null;
      })()
    : null;

  // Your own reminders that have slipped. Skipped in showcase for the same
  // reason the reminders panel is: they're real personal notes.
  const reminderAttention = ctx.showcase
    ? null
    : selectOrThrow(
        ctx.supabase
          .from("reminders")
          .select("id", { count: "exact", head: true })
          // Team ones + MY personal ones, stated in the query. RLS (0008)
          // already enforces exactly this; saying it here too means a drifted
          // policy can never count someone else's private notes at me.
          .or(`scope.eq.team,owner_id.eq.${ctx.userId}`)
          .eq("done", false)
          .lt("due_on", todayInIstanbul()),
        "overdue reminders count"
      );

  // Contracts running out inside 30 days — the one management signal with a
  // real deadline attached. Finance members only: the chip opens a /finance page,
  // which 404s for everyone else, admins included.
  const financeMember = isFinanceMember(ctx);
  const contractAttention = financeMember.then((yes) =>
    yes
      ? selectOrThrow(
          ctx.supabase
            .from("contracts")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .eq("status", "active")
            .gte("ends_on", todayInIstanbul())
            .lte("ends_on", addDays(todayInIstanbul(), 30)),
          "expiring contracts count"
        )
      : null
  );

  // Open company ideas you haven't voted on. Auto-promote needs EVERYONE with
  // Work access to upvote, so one person forgetting parks an idea forever —
  // this is the only prompt that exists. Deliberately a count on the dashboard
  // and NOT a notification: a recurring "you haven't voted" ping is how people
  // learn to ignore notifications entirely.
  const voteAttention = canAccess(ctx, "work")
    ? (async () => {
        const [open, mine] = await Promise.all([
          rowsOrThrow(
            ctx.supabase
              .from("ideas")
              .select("id")
              .eq("is_demo", ctx.showcase)
              .eq("status", "open")
              .is("project_id", null),
            "open ideas"
          ),
          rowsOrThrow(
            ctx.supabase
              .from("idea_votes")
              .select("idea_id")
              .eq("user_id", ctx.userId),
            "my idea votes"
          ),
        ]);
        const voted = new Set(mine.map((v) => v.idea_id));
        return open.filter((i) => !voted.has(i.id)).length;
      })()
    : null;

  const workStats = canAccess(ctx, "work")
    ? Promise.all([
        selectOrThrow(
          ctx.supabase
            .from("projects")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .eq("status", "active"),
          "active projects count"
        ),
        selectOrThrow(
          ctx.supabase
            .from("ideas")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .eq("status", "open"),
          "open ideas count"
        ),
      ])
    : null;

  const learnStats = canAccess(ctx, "learn")
    ? (() => {
        const today = todayInIstanbul();
        return selectOrThrow(
          ctx.supabase
            .from("sprints")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .lte("starts_on", today)
            .gte("ends_on", today),
          "active sprints count"
        );
      })()
    : null;

  const marketingStats = canAccess(ctx, "marketing")
    ? selectOrThrow(
        ctx.supabase
          .from("marketing_campaigns")
          .select("id", { count: "exact", head: true })
          .eq("is_demo", ctx.showcase)
          .eq("status", "running"),
        "running campaigns count"
      )
    : null;

  const commsStats = canAccess(ctx, "comms")
    ? Promise.all([
        selectOrThrow(
          ctx.supabase
            .from("contacts")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .eq("kind", "lead"),
          "leads count"
        ),
        selectOrThrow(
          ctx.supabase
            .from("contacts")
            .select("id", { count: "exact", head: true })
            .eq("is_demo", ctx.showcase)
            .eq("kind", "client"),
          "clients count"
        ),
      ])
    : null;

  const [
    attentionRes,
    learnAttentionRes,
    reminderAttentionRes,
    contractAttentionRes,
    voteAttentionRes,
    debugRes,
    workRes,
    learnRes,
    marketingRes,
    commsRes,
    activity,
    members,
    remindersRes,
    pinsRes,
    rosterRes,
    agreedRes,
    inFinance,
  ] = await Promise.all([
    attentionStats,
    learnAttention,
    reminderAttention,
    contractAttention,
    voteAttention,
    debugStats,
    workStats,
    learnStats,
    marketingStats,
    commsStats,
    getActivity(ctx),
    getMembersMap(ctx.supabase),
    // Reminders + announcements have no demo equivalent (no is_demo column) and
    // hold real personal notes / real company announcements, so both are
    // skipped in showcase mode — nothing real reaches a client being demoed.
    ctx.showcase
      ? null
      : rowsOrThrow(
          ctx.supabase
            .from("reminders")
            .select("*")
            // "Just me" means just me: team reminders + my own personal ones.
            // RLS (0008) is the real wall — this explicit filter is the app
            // stating the same rule, so a policy drift in the database can
            // never surface a teammate's private notes on my dashboard.
            .or(`scope.eq.team,owner_id.eq.${ctx.userId}`)
            .order("done", { ascending: true })
            .order("created_at", { ascending: false }),
          "reminders"
        ),
    // Pinboard notes — real internal notes with no demo equivalent, so skipped
    // in showcase for the same reason the reminders above are. No audience
    // filter here: RLS (0066) already returns only the notes this person is
    // addressed by, and restating the rule in the client would mean writing the
    // work-implies-learn subtlety down twice.
    ctx.showcase
      ? null
      : rowsOrThrow(
          ctx.supabase
            .from("pinboard_notes")
            .select("*")
            .order("created_at", { ascending: false }),
          "pinboard notes"
        ),
    // Who the composer can address, for its "N people will see this" preview.
    // Admins only, and null for everyone else — this is a picture of who
    // belongs to what, and props reach the client for every user who renders
    // the pinboard, not just the ones who can open the composer.
    ctx.isAdmin && !ctx.showcase ? getAudienceRoster(ctx) : null,
    // Agreed: what I promised and is late, and what waits for my answer.
    isTeamMember(ctx).then((yes) => (yes ? getAttention(ctx, todayInIstanbul()) : null)),
    financeMember,
  ]);

  // Assemble the stat row in a stable, deliberate order once the data landed.
  const stats: SectionStat[] = [];
  let myTasks = 0;
  let myTaskRows: MyTask[] = [];

  if (debugRes) {
    const [{ count: open }, { count: mine, data: rows }] = debugRes;
    myTasks = mine ?? 0;
    myTaskRows = (rows ?? []).map((t) => ({
      id: t.id,
      title: t.title,
      state: t.state,
      dueOn: t.due_on,
      // A to-one embed: an object at runtime, typed as a list without schema types.
      project: (t.projects as unknown as { name: string } | null)?.name ?? null,
    }));
    stats.push({
      section: "debug",
      href: "/debug",
      figures: [
        { value: `${open ?? 0}`, label: "open" },
        { value: `${mine ?? 0}`, label: "yours" },
      ],
    });
  }

  if (workRes) {
    const [{ count: active }, { count: ideas }] = workRes;
    stats.push({
      section: "work",
      href: "/work",
      figures: [
        { value: `${active ?? 0}`, label: "projects" },
        { value: `${ideas ?? 0}`, label: "ideas" },
      ],
    });
  }

  if (learnRes) {
    const { count: active } = learnRes;
    stats.push({
      section: "learn",
      href: "/learn",
      figures: [
        { value: `${active ?? 0}`, label: active === 1 ? "sprint" : "sprints" },
      ],
    });
  }

  if (marketingRes) {
    const { count: running } = marketingRes;
    stats.push({
      section: "marketing",
      href: "/marketing",
      figures: [
        {
          value: `${running ?? 0}`,
          label: running === 1 ? "campaign" : "campaigns",
        },
      ],
    });
  }

  if (commsRes) {
    const [{ count: leads }, { count: clients }] = commsRes;
    stats.push({
      section: "comms",
      href: "/comms",
      figures: [
        { value: `${leads ?? 0}`, label: "leads" },
        { value: `${clients ?? 0}`, label: "clients" },
      ],
    });
  }

  // A section hidden from the nav (HIDDEN_NAV) loses its dashboard tile too:
  // Management's figures live in Finance now; Comms and Marketing are parked.
  for (let i = stats.length - 1; i >= 0; i--) {
    if (HIDDEN_SECTIONS.has(stats[i].section)) stats.splice(i, 1);
  }

  // What actually needs this person today. Rendered above everything else.
  const [overdueRes, suggestedRes] = attentionRes ?? [];
  const overdueCount = overdueRes?.count ?? 0;
  const suggestedCount = suggestedRes?.count ?? 0;
  const goalsLeft = learnAttentionRes?.left ?? 0;
  const dueReminders = reminderAttentionRes?.count ?? 0;
  const expiringContracts = contractAttentionRes?.count ?? 0;
  const unvotedIdeas = voteAttentionRes ?? 0;
  const agreedLate = agreedRes?.late ?? 0;
  const agreedAnswer = agreedRes?.answer ?? 0;
  // The strip renders only when it has something to say. A permanent bar
  // reading all zeros is furniture, not an answer to "what needs me".
  const needsYou =
    overdueCount > 0 ||
    suggestedCount > 0 ||
    goalsLeft > 0 ||
    dueReminders > 0 ||
    expiringContracts > 0 ||
    unvotedIdeas > 0 ||
    agreedLate > 0 ||
    agreedAnswer > 0;

  // Quick actions — the one-click primitives, gated by what you can CHANGE, not
  // merely reach: every one of these opens a create form, and a view-only member
  // offered "New project" would fill it in and be refused on submit.
  const actions: QuickAction[] = [];
  if (canWrite(ctx, "debug"))
    actions.push({ label: "New task", href: "/debug/new" });
  if (canWrite(ctx, "work")) {
    actions.push({ label: "New idea", href: "/work/ideas/new" });
    actions.push({ label: "New project", href: "/work/projects/new" });
  }
  if (inFinance) {
    actions.push({ label: "New transaction", href: "/finance/transactions/new" });
    actions.push({ label: "New contract", href: "/finance/contracts/new" });
  }
  if (canWrite(ctx, "marketing"))
    actions.push({ label: "New campaign", href: "/marketing/new-campaign" });
  if (canWrite(ctx, "comms"))
    actions.push({ label: "New contact", href: "/comms/new" });
  if (ctx.isAdmin)
    actions.push({ label: "New sprint", href: "/learn/new" });

  // Only the first few surface here. Seven equal-weight "New …" buttons sat
  // above every piece of information on the page, but creating is the rarer
  // dashboard action — most visits are "what's happening?". The rest stay one
  // ⌘K away; the palette already indexes every create route.
  const QUICK_ACTION_LIMIT = 3;
  const shownActions = actions.slice(0, QUICK_ACTION_LIMIT);

  // Heavy, data-dense routes worth warming in the background from the dashboard.
  const heavyRoutes: string[] = [];
  if (inFinance) heavyRoutes.push("/finance");
  if (canAccess(ctx, "debug")) heavyRoutes.push("/debug");
  // Messages qualifies on frequency rather than weight: it's checked many times
  // a day, and a cold open means a full presence + inbox wave before anything
  // paints.
  if (canAccess(ctx, "chat")) heavyRoutes.push("/messages");

  // Both are null in showcase mode (deliberately skipped), else a real array.
  const reminders = (remindersRes ?? []) as Reminder[];
  const pins = (pinsRes ?? []) as PinboardNote[];

  // A board with notes leads the page; an empty one is only a prompt to write,
  // so it sits under the things that need doing.
  const pinboard = !ctx.showcase && (
    <div className="mb-6">
      <Pinboard notes={pins} members={members} isAdmin={ctx.isAdmin} roster={rosterRes} />
    </div>
  );

  const hasTaskLine = canAccess(ctx, "debug") && myTasks > 0;

  return (
    <>
      {/* Live dashboard: team reminders and the pinboard update in place.
          Skipped in showcase (both are hidden there). */}
      {!ctx.showcase && (
        <LiveRefresh tables={["reminders", "pinboard_notes"]} />
      )}
      {/* On phone the daily intro is hidden, so the nav bar carries its
          time-of-day greeting instead ("Morning, Majed", Istanbul time, the
          intro's own wording); desktop keeps "Hey, name". No `actions` on this
          PageHeader: the shell owns Home's nav-bar trailing edge. */}
      {/* The fallback line ("Everything Kagu runs on…") is a tagline, not news:
          on a phone, where it was the first thing under the nav bar, it's
          hidden (`phoneDescription={false}`) and the header block takes no
          room, so "Needs you" leads. The debug-task line, which is news,
          still shows. */}
      <PageHeader
        title={`Hey, ${firstName}`}
        phoneTitle={`${istanbulGreeting()}, ${firstName}`}
        text
        description={
          hasTaskLine
            ? `You have ${myTasks} debug ${myTasks === 1 ? "task" : "tasks"} on your plate.`
            : "Everything Kagu runs on, in one quiet place."
        }
        phoneDescription={hasTaskLine ? undefined : false}
      />
      {/* Desktop: Pinboard, then "Needs you" (source order, unchanged). Phone:
          a flex column whose `order-first` puts "Needs you" on top, so what
          needs YOU is the first thing under the nav bar. */}
      <div className="max-md:flex max-md:flex-col">
        {/* First thing under the greeting, where the announcement banner used to
            sit. A pinned note with the "All members" audience says everything an
            announcement said and also says who it is for, so keeping both put two
            composers for one job at the top of the page. */}
        {pins.length > 0 && pinboard}
        <PrefetchHeavy routes={heavyRoutes} />

        {/* What needs YOU, before anything else on the page. Each count links
            straight to the matching view rather than to the section's front door,
            so the number is actionable and not just informative. */}
        {needsYou && (
          // Desktop: one bordered strip that wraps. Phone: one horizontal row of
          // 44px chips that scrolls edge to edge (-mx-4 cancels the 16px page
          // gutter, px-4 puts the first chip back on it), with no card around it.
          <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 max-md:order-first max-md:mb-5 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:py-0 max-md:scrollbar-none">
            <span className="me-1 shrink-0 text-[calc(13px*var(--text-scale,1))] font-semibold uppercase tracking-wide text-ink">
              Needs you
            </span>
            {agreedLate > 0 && (
              <Link
                href="/agreed"
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-danger/30 bg-danger/10 px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-danger transition-colors duration-150 hover:bg-danger/15"
              >
                <span className="font-mono font-medium">{agreedLate}</span>
                promised and late
                <LinkPending />
              </Link>
            )}
            {agreedAnswer > 0 && (
              <Link
                href="/agreed"
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-amber/30 bg-amber/10 px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-amber transition-colors duration-150 hover:bg-amber/15"
              >
                <span className="font-mono font-medium">{agreedAnswer}</span>
                waiting for your yes
                <LinkPending />
              </Link>
            )}
            {overdueCount > 0 && (
              <Link
                // ⚠️ Was `?preset=mine&sort=deadline` — but there is no `preset`
                // param. The board reads `b`/`s`/`p`/`k`/`a`/`q`/`sort`
                // (lib/use-board-filters.ts), so the old link silently landed on
                // an unfiltered board: the one deep-link the app had, filtering
                // nothing. `a` is the assignee filter (an array param, so a single
                // id is valid).
                href={`/debug?a=${ctx.userId}&sort=deadline`}
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-danger/30 bg-danger/10 px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-danger transition-colors duration-150 hover:bg-danger/15"
              >
                <span className="font-mono font-medium">{overdueCount}</span>
                overdue
                <LinkPending />
              </Link>
            )}
            {suggestedCount > 0 && (
              <Link
                href="/debug"
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:border-line-strong hover:bg-raised hover:text-ink"
              >
                <span className="font-mono font-medium text-ink">
                  {suggestedCount}
                </span>
                suggested for you
                <LinkPending />
              </Link>
            )}
            {dueReminders > 0 && (
              <Link
                href="/#reminders"
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-danger/30 bg-danger/10 px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-danger transition-colors duration-150 hover:bg-danger/15"
              >
                <span className="font-mono font-medium">{dueReminders}</span>
                reminder{dueReminders === 1 ? "" : "s"} due
                <LinkPending />
              </Link>
            )}
            {goalsLeft > 0 && learnAttentionRes && (
              <Link
                href={`/learn/${learnAttentionRes.sprintId}`}
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:border-line-strong hover:bg-raised hover:text-ink"
              >
                <span className="font-mono font-medium text-ink">{goalsLeft}</span>
                goal{goalsLeft === 1 ? "" : "s"} to tick
                <LinkPending />
              </Link>
            )}
            {unvotedIdeas > 0 && (
              <Link
                href="/work?tab=ideas"
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:border-line-strong hover:bg-raised hover:text-ink"
              >
                <span className="font-mono font-medium text-ink">
                  {unvotedIdeas}
                </span>
                need{unvotedIdeas === 1 ? "s" : ""} your vote
                <LinkPending />
              </Link>
            )}
            {expiringContracts > 0 && (
              <Link
                href="/finance/contracts"
                className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-amber/30 bg-amber/10 px-2 py-1 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-amber transition-colors duration-150 hover:bg-amber/15"
              >
                <span className="font-mono font-medium">{expiringContracts}</span>
                contract{expiringContracts === 1 ? "" : "s"} ending
                <LinkPending />
              </Link>
            )}
          </div>
        )}
      </div>

      {canAccess(ctx, "debug") && (
        <MyTasks
          tasks={myTaskRows}
          total={myTasks}
          today={todayInIstanbul()}
          boardHref={`/debug?a=${ctx.userId}&sort=deadline`}
          canEdit={canWrite(ctx, "debug")}
        />
      )}

      <div className="mb-6 flex flex-wrap items-center gap-2 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-4 max-md:scrollbar-none">
        {shownActions.map((action) => (
          <Link
            key={action.href}
            href={action.href}
            className="pressable chrome inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface px-3 py-1.5 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))] text-muted transition-colors duration-150 hover:border-primary/40 hover:bg-raised hover:text-ink"
          >
            <Plus className="size-3.5 text-faint" aria-hidden />
            {action.label}
            <LinkPending />
          </Link>
        ))}
        {actions.length > shownActions.length && (
          <span className="text-[calc(11px*var(--text-scale,1))] text-faint touch:hidden max-md:hidden">
            more with <kbd className="font-mono">⌘K</kbd>
          </span>
        )}
      </div>
      <div id="reminders" className="mb-6 scroll-mt-4">
        <Reminders reminders={reminders} members={members} meId={ctx.userId} />
      </div>
      {pins.length === 0 && pinboard}

      {/* One row of numbers, not six cards. Each section is a column of
          figures; the section name is the link. The figures are DISPLAY type —
          the step between the 48px greeting and the body. */}
      {stats.length > 0 && (
        <div
          className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-[repeat(var(--stat-cols),minmax(0,1fr))]"
          style={{
            // The column count FOLLOWS the data. Hardcoding six left a member
            // who can't reach every section staring at empty cells — bare gap
            // color in the shape of a tile, which announces "something is
            // hidden from you". Membership is invisible until it matters.
            "--stat-cols": Math.min(stats.length, 6),
          } as CSSProperties}
        >
          {stats.map((s, i) => {
            // Each tile IS a section, so it wears that section's colour — the
            // same one the sidebar tab wears. That's what makes this row and
            // the nav read as one object rather than two lists that happen to
            // share names. The colour lands on the label and a hairline at the
            // top edge; the figures stay --ink, because they're the content.
            const accent = accentForSection(s.section);
            return (
              <Link
                key={s.section}
                href={s.href}
                style={accent ? { color: accentVar(accent) } : undefined}
                className={cn(
                  "group pressable relative bg-surface p-4 transition-colors duration-150 hover:bg-raised md:p-5",
                  // The narrow breakpoints have fixed column counts, so a stat
                  // count that doesn't divide evenly leaves a hole at the end of
                  // the last row — the same tell as above, just narrower. The
                  // first tile absorbs the remainder so every row ends flush.
                  stats.length % 2 === 1 && i === 0 && "col-span-2 sm:col-span-1",
                  stats.length % 3 === 1 && i === 0 && "sm:col-span-3 lg:col-span-1",
                  stats.length % 3 === 2 && i === 0 && "sm:col-span-2 lg:col-span-1"
                )}
              >
                {/* The section's hairline across the top edge. Static: it used to
                    wipe in on every visit to Home. */}
                {accent && (
                  <span
                    aria-hidden
                    className="absolute inset-x-0 top-0 h-0.5"
                    style={{ backgroundColor: accentMix(accent, 55) }}
                  />
                )}
                {/* Inherits the accent set on the Link — currentColor rather
                    than a second style object. A fixed word, so UPPERCASE. */}
                <span
                  className={cn(
                    "flex items-center gap-1 text-[calc(11px*var(--text-scale,1))] font-medium uppercase tracking-wide touch:text-xs",
                    !accent && "text-faint"
                  )}
                >
                  {SECTION_LABELS[s.section].replace("Kagu ", "")}
                  <ArrowUpRight
                    className="size-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 touch:opacity-100"
                    aria-hidden
                  />
                </span>
                <span className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3">
                  {s.figures.map((f) => (
                    <span key={f.label} className="flex flex-col">
                      <span className="font-mono text-[calc(28px*var(--text-scale,1))] leading-none font-medium tracking-[-0.03em] text-ink tabular-nums lg:text-[calc(34px*var(--text-scale,1))]">
                        {f.value}
                      </span>
                      <span className="mt-1 text-[calc(11px*var(--text-scale,1))] text-muted touch:text-xs">{f.label}</span>
                    </span>
                  ))}
                </span>
                <LinkPending />
              </Link>
            );
          })}
        </div>
      )}

      {/* Activity is the only genuinely live thing here, so it gets the full
          width rather than a 20rem rail that dropped below six cards of
          navigation on anything narrower than lg. */}
      <ActivityFeed items={activity} members={members} />

      {/* Showcase is a MODE SWITCH that changes every number above. It used to
          sit as the 8th chip in a row of "New …" links, one mis-click away.
          Down here, alone, it reads as the deliberate act it is. */}
      {!ctx.showcase && (
        <div className="mt-8 flex justify-end border-t border-line pt-4">
          <ShowcaseToggle />
        </div>
      )}
    </>
  );
}
