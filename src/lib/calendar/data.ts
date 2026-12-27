import "server-only";
import { canAccess, type SessionContext } from "@/lib/data/session";
import { getMembersMap } from "@/lib/data/members";
import { allRowsOrThrow } from "@/lib/data/query";
import { isFinanceMember } from "@/lib/fin/access";
import { isTeamMember } from "@/lib/agreed/access";
import { formatMoney } from "@/lib/utils";
import type { CalendarEntry } from "@/lib/calendar/logic";

/**
 * Everything with a date between `from` and `to`, from the sections this person
 * can already open. Nothing is stored for the calendar itself: each entry links
 * back to where it lives, and row security still decides what a query returns.
 */
export async function getCalendar(ctx: SessionContext, from: string, to: string): Promise<CalendarEntry[]> {
  const db = ctx.supabase;
  const [team, finance] = await Promise.all([isTeamMember(ctx), isFinanceMember(ctx)]);
  const none: CalendarEntry[] = [];
  const real = !ctx.showcase;
  const names = getMembersMap(db);
  const first = async (id: string | null) => (id ? ((await names)[id]?.name.split(" ")[0] ?? undefined) : undefined);

  const sources: (Promise<CalendarEntry[]> | CalendarEntry[])[] = [
    team
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("team_items")
              .select("id,kind,title,owner_id,due_on,done_at,project_id", { count: "exact" })
              .is("removed_at", null)
              .gte("due_on", from)
              .lte("due_on", to)
              .order("id")
              .range(a, b),
          "calendar team_items"
        ).then((rows) =>
          Promise.all(
            rows.map(async (r) => ({
              key: `i-${r.id}`,
              kind: r.kind as "todo" | "goal",
              date: r.due_on as string,
              title: r.title as string,
              detail: await first(r.owner_id),
              href: r.kind === "goal" ? "/agreed/projects" : r.owner_id === ctx.userId ? "/agreed" : "/agreed/weekly",
              mine: r.owner_id === ctx.userId,
              done: r.done_at !== null,
            }))
          )
        )
      : none,
    team
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("team_meetings")
              .select("id,title,held_on", { count: "exact" })
              .gte("held_on", from)
              .lte("held_on", to)
              .order("id")
              .range(a, b),
          "calendar team_meetings"
        ).then((rows) =>
          rows.map((r) => ({
            key: `m-${r.id}`,
            kind: "meeting" as const,
            date: r.held_on as string,
            title: r.title as string,
            href: `/agreed/meetings/${r.id}`,
          }))
        )
      : none,
    canAccess(ctx, "debug")
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("debug_tasks")
              .select("id,title,due_on,state,assignee_id", { count: "exact" })
              .eq("is_demo", ctx.showcase)
              .is("archived_at", null)
              .gte("due_on", from)
              .lte("due_on", to)
              .order("id")
              .range(a, b),
          "calendar debug_tasks"
        ).then((rows) =>
          Promise.all(
            rows.map(async (r) => ({
              key: `t-${r.id}`,
              kind: "task" as const,
              date: r.due_on as string,
              title: r.title as string,
              detail: await first(r.assignee_id),
              href: `/debug?q=${encodeURIComponent(r.title as string)}`,
              mine: r.assignee_id === ctx.userId,
              done: r.state === "done",
            }))
          )
        )
      : none,
    canAccess(ctx, "work")
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("projects")
              .select("id,name,status,due_on", { count: "exact" })
              .eq("is_demo", ctx.showcase)
              .gte("due_on", from)
              .lte("due_on", to)
              .order("id")
              .range(a, b),
          "calendar projects"
        ).then((rows) =>
          rows.map((r) => ({
            key: `p-${r.id}`,
            kind: "project" as const,
            date: r.due_on as string,
            title: r.name as string,
            detail: "Deadline",
            href: `/work/projects/${r.id}`,
            done: r.status === "done",
          }))
        )
      : none,
    // Client plans have no demo rows, so they stay out of a client demo.
    real && canAccess(ctx, "work")
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("project_milestones")
              .select("id,project_id,title,status,target_on,projects(name)", { count: "exact" })
              .gte("target_on", from)
              .lte("target_on", to)
              .order("id")
              .range(a, b),
          "calendar project_milestones"
        ).then((rows) =>
          rows.map((r) => ({
            key: `ph-${r.id}`,
            kind: "phase" as const,
            date: r.target_on as string,
            title: r.title as string,
            detail: (r.projects as unknown as { name: string } | null)?.name,
            href: `/work/projects/${r.project_id}/client`,
            done: r.status === "done",
          }))
        )
      : none,
    canAccess(ctx, "learn")
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("sprints")
              .select("id,title,starts_on,ends_on", { count: "exact" })
              .eq("is_demo", ctx.showcase)
              .or(`and(starts_on.gte.${from},starts_on.lte.${to}),and(ends_on.gte.${from},ends_on.lte.${to})`)
              .order("id")
              .range(a, b),
          "calendar sprints"
        ).then((rows) =>
          rows.flatMap((r) =>
            (["starts_on", "ends_on"] as const)
              .filter((c) => r[c] && r[c] >= from && r[c] <= to)
              .map((c) => ({
                key: `s-${r.id}-${c}`,
                kind: "sprint" as const,
                date: r[c] as string,
                title: r.title as string,
                detail: c === "starts_on" ? "Starts" : "Ends",
                href: `/learn/${r.id}`,
              }))
          )
        )
      : none,
    real
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("reminders")
              .select("id,text,scope,done,due_on", { count: "exact" })
              // Same rule the dashboard states: the team's, and my own.
              .or(`scope.eq.team,owner_id.eq.${ctx.userId}`)
              .gte("due_on", from)
              .lte("due_on", to)
              .order("id")
              .range(a, b),
          "calendar reminders"
        ).then((rows) =>
          rows.map((r) => ({
            key: `r-${r.id}`,
            kind: "reminder" as const,
            date: r.due_on as string,
            title: r.text as string,
            detail: r.scope === "team" ? "Everyone" : "Just you",
            href: "/#reminders",
            mine: r.scope !== "team",
            done: r.done as boolean,
          }))
        )
      : none,
    finance
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("fin_invoices")
              .select("id,due_date,status,gross_minor,currency,internal_number", { count: "exact" })
              .not("status", "in", "(draft,void)")
              .gte("due_date", from)
              .lte("due_date", to)
              .order("id")
              .range(a, b),
          "calendar fin_invoices"
        ).then((rows) =>
          rows.map((r) => ({
            key: `inv-${r.id}`,
            kind: "money" as const,
            date: r.due_date as string,
            title: `Invoice ${r.internal_number ?? ""}`.trim(),
            detail: `Due in, ${formatMoney(Number(r.gross_minor) / 100, r.currency as string)}`,
            href: `/finance/invoices/${r.id}`,
            done: r.status === "paid",
          }))
        )
      : none,
    finance
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("fin_recurring_rules")
              .select("id,description,direction,amount_minor,currency,next_date", { count: "exact" })
              .eq("active", true)
              .gte("next_date", from)
              .lte("next_date", to)
              .order("id")
              .range(a, b),
          "calendar fin_recurring_rules"
        ).then((rows) =>
          rows.map((r) => ({
            key: `rule-${r.id}`,
            kind: "money" as const,
            date: r.next_date as string,
            title: r.description as string,
            detail: `${r.direction === "in" ? "Comes in" : "Goes out"}, ${formatMoney(Number(r.amount_minor) / 100, r.currency as string)}`,
            href: "/finance/expenses",
          }))
        )
      : none,
    // The contracts screen lives in Finance and reads a Management table.
    finance && canAccess(ctx, "management")
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("contracts")
              .select("id,title,client,ends_on,status", { count: "exact" })
              .eq("is_demo", ctx.showcase)
              .neq("status", "terminated")
              .gte("ends_on", from)
              .lte("ends_on", to)
              .order("id")
              .range(a, b),
          "calendar contracts"
        ).then((rows) =>
          rows.map((r) => ({
            key: `c-${r.id}`,
            kind: "contract" as const,
            date: r.ends_on as string,
            title: r.title as string,
            detail: "Ends",
            href: `/finance/contracts/${r.id}`,
          }))
        )
      : none,
  ];
  return (await Promise.all(sources)).flat();
}
