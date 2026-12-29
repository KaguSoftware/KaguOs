import { cache } from "react";
import { canAccess, type SessionContext } from "@/lib/data/session";
import { selectOrThrow } from "@/lib/data/query";
import { todayInIstanbul } from "@/lib/utils";
import type { Section } from "@/lib/types";

/**
 * One section's live figure, for the mobile menu's tiles.
 *
 * `weight` is what makes the menu reshape itself: a section with real work in
 * it claims more of the screen than a quiet one, so the layout reads as the
 * state of the company rather than a fixed list of destinations.
 */
export type PulseStat = {
  section: Section;
  value: number;
  /** Reads under the number: "open", "projects", "sprints". */
  label: string;
  /** How loud this tile should be. 0 = nothing going on. */
  weight: number;
};

export type Pulse = {
  stats: Partial<Record<Section, PulseStat>>;
  /** Tasks assigned to you, overdue. The one number that's about YOU. */
  overdue: number;
};

/**
 * The numbers behind the mobile menu.
 *
 * ONE parallel wave, head-only counts (no rows come back), and cache()-wrapped
 * so the layout pays for it once per request no matter who else asks. It rides
 * in the same slot as getPresence, which the layout already awaits after its
 * main wave — so this costs no extra round-trip on a navigation.
 *
 * Deliberately NOT the dashboard's numbers: that page fetches richer data
 * (recurring items, FX, activity) which would be far too heavy to run on every
 * page just to label a menu.
 */
export const getPulse = cache(async function getPulse(
  ctx: SessionContext
): Promise<Pulse> {
  const today = todayInIstanbul();
  const demo = ctx.showcase;

  // Each count throws on a failed query rather than quietly reporting 0 — a
  // menu tile showing "0 open" when the query actually failed is the same
  // silent lie the section pages used to tell.
  const head = { count: "exact", head: true } as const;
  const db = ctx.supabase;

  const jobs = {
    debug: canAccess(ctx, "debug")
      ? selectOrThrow(
          db.from("debug_tasks").select("id", head).eq("is_demo", demo)
            .is("archived_at", null).eq("state", "open"),
          "pulse: debug_tasks"
        )
      : null,
    overdue: canAccess(ctx, "debug")
      ? selectOrThrow(
          db.from("debug_tasks").select("id", head).eq("is_demo", demo)
            .is("archived_at", null).eq("assignee_id", ctx.userId).neq("state", "done").lt("due_on", today),
          "pulse: debug_tasks"
        )
      : null,
    work: canAccess(ctx, "work")
      ? selectOrThrow(
          db.from("projects").select("id", head).eq("is_demo", demo).eq("status", "active"),
          "pulse: projects"
        )
      : null,
    learn: canAccess(ctx, "learn")
      ? selectOrThrow(
          db.from("sprints").select("id", head).eq("is_demo", demo).lte("starts_on", today).gte("ends_on", today),
          "pulse: sprints"
        )
      : null,
    // Posts in flight, not running campaigns: the unit of work in this section
    // is the post (0068), and "2 campaigns" on the tile says nothing about
    // whether anyone owes anything this week.
    marketing: canAccess(ctx, "marketing")
      ? selectOrThrow(
          db.from("marketing_posts").select("id", head).eq("is_demo", demo).neq("status", "posted"),
          "pulse: marketing_posts"
        )
      : null,
    comms: canAccess(ctx, "comms")
      ? selectOrThrow(
          db.from("contacts").select("id", head).eq("is_demo", demo).eq("kind", "lead"),
          "pulse: contacts"
        )
      : null,
  };

  const [debug, overdue, work, learn, marketing, comms] = await Promise.all([
    jobs.debug,
    jobs.overdue,
    jobs.work,
    jobs.learn,
    jobs.marketing,
    jobs.comms,
  ]);

  const stats: Partial<Record<Section, PulseStat>> = {};
  const put = (
    section: Section,
    res: { count: number | null } | null,
    label: string,
    singular?: string
  ) => {
    if (!res) return;
    const value = res.count ?? 0;
    stats[section] = {
      section,
      value,
      label: value === 1 && singular ? singular : label,
      weight: value,
    };
  };

  put("debug", debug, "open");
  put("work", work, "projects", "project");
  put("learn", learn, "sprints", "sprint");
  put("marketing", marketing, "videos", "video");
  put("comms", comms, "leads", "lead");

  return { stats, overdue: overdue?.count ?? 0 };
});
