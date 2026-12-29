import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays } from "@/lib/dates";
import { allRowsOrThrow, rowsOrThrow } from "@/lib/data/query";
import type { DigestAccess, DigestMoney, DigestRows } from "@/lib/digest/logic";
import { agingBucket, openInvoices } from "@/lib/fin/aging";
import { loadCategories, loadInvoices, loadPayments } from "@/lib/fin/read/revenue";
import { classifyPosted, txTry } from "@/lib/fin/readutil";
import type { FinTransaction } from "@/lib/fin/types";

type Week = { from: string; to: string };

/** Istanbul is UTC+3 all year. A finished task carries a moment, not a day. */
const startOf = (date: string) => `${date}T00:00:00+03:00`;

/**
 * Every row the digest needs, once, for everyone. `access` says which parts to
 * read at all: one person's for the page, everything for the Monday job, where
 * digestFor() then narrows it per person.
 */
export async function getDigestRows(
  db: SupabaseClient,
  access: DigestAccess,
  week: Week,
  today: string
): Promise<DigestRows> {
  const until = startOf(addDays(week.to, 1));
  const soon = addDays(today, 6);

  const [profiles, projects, tasksDone, tasksDue, promisesDone, promisesDue, decisions, money] = await Promise.all([
    rowsOrThrow<{ id: string; full_name: string | null; email: string }>(
      db.from("profiles").select("id, full_name, email").eq("kind", "member"),
      "digest profiles"
    ),
    access.debug || access.work || access.team
      ? rowsOrThrow<{ id: string; name: string; status: string; due_on: string | null }>(
          db.from("projects").select("id, name, status, due_on").eq("is_demo", false),
          "digest projects"
        )
      : [],
    access.debug
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("debug_tasks")
              .select("title, owner:assignee_id, project_id, due:due_on", { count: "exact" })
              .eq("is_demo", false)
              .eq("state", "done")
              .gte("done_at", startOf(week.from))
              .lt("done_at", until)
              .order("id")
              .range(a, b),
          "digest tasks done"
        )
      : [],
    access.debug
      ? allRowsOrThrow(
          (a, b) =>
            db
              .from("debug_tasks")
              .select("title, owner:assignee_id, project_id, due:due_on", { count: "exact" })
              .eq("is_demo", false)
              .is("archived_at", null)
              .neq("state", "done")
              .lte("due_on", soon)
              .order("id")
              .range(a, b),
          "digest tasks due"
        )
      : [],
    access.team
      ? rowsOrThrow(
          db
            .from("team_items")
            .select("title, owner:owner_id, project_id, due:due_on")
            .is("removed_at", null)
            .gte("done_at", startOf(week.from))
            .lt("done_at", until)
            .order("done_at"),
          "digest promises done"
        )
      : [],
    access.team
      ? rowsOrThrow(
          db
            .from("team_items")
            .select("title, owner:owner_id, project_id, due:due_on")
            .is("removed_at", null)
            .is("done_at", null)
            .lte("due_on", soon)
            .order("due_on"),
          "digest promises due"
        )
      : [],
    access.team
      ? rowsOrThrow<{ body: string }>(
          db
            .from("team_decisions")
            .select("body")
            .is("removed_at", null)
            .gte("decided_on", week.from)
            .lte("decided_on", week.to)
            .order("created_at"),
          "digest decisions"
        )
      : [],
    access.finance ? getMoney(db, week, today) : null,
  ]);

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const task = (r: { title: string; owner: string | null; project_id: string | null; due: string | null }) => ({
    title: r.title,
    owner: r.owner,
    project: r.project_id ? (projectName.get(r.project_id) ?? null) : null,
    due: r.due,
  });
  return {
    names: Object.fromEntries(profiles.map((p) => [p.id, p.full_name || p.email])),
    tasksDone: tasksDone.map(task),
    tasksDue: tasksDue.map(task),
    promisesDone: promisesDone.map(task),
    promisesDue: promisesDue.map(task),
    decisions: decisions.map((d) => d.body),
    projectsLate: projects
      .filter((p) => p.status === "active" && p.due_on !== null && p.due_on < today)
      .map((p) => ({ name: p.name, due: p.due_on as string })),
    money,
  };
}

/** Same sums as Finance's own overview: posted rows, reversals netted, in lira. */
async function getMoney(db: SupabaseClient, week: Week, today: string): Promise<DigestMoney> {
  const [transactions, categories, invoices, payments] = await Promise.all([
    allRowsOrThrow<FinTransaction>(
      (a, b) =>
        db
          .from("fin_transactions")
          .select("*", { count: "exact" })
          .eq("status", "posted")
          .gte("occurred_on", week.from)
          .lte("occurred_on", week.to)
          .order("id")
          .range(a, b),
      "digest transactions"
    ),
    loadCategories(db),
    loadInvoices(db),
    loadPayments(db),
  ]);
  // A reversal is counted by what it reverses, which can be from an earlier week.
  const here = new Set(transactions.map((t) => t.id));
  const missing = transactions.flatMap((t) => (t.reverses_id && !here.has(t.reverses_id) ? [t.reverses_id] : []));
  const reversed =
    missing.length > 0
      ? await rowsOrThrow<FinTransaction>(db.from("fin_transactions").select("*").in("id", missing), "digest reversed")
      : [];

  let inTryMinor = 0;
  let outTryMinor = 0;
  for (const c of classifyPosted([...transactions, ...reversed], categories)) {
    if (!here.has(c.tx.id)) continue;
    if (c.kind === "income") inTryMinor += c.sign * txTry(c.tx);
    else outTryMinor += c.sign * txTry(c.tx);
  }
  const overdue = openInvoices(invoices, payments).filter((i) => agingBucket(i.dueDate, today) !== "current");
  return {
    inTryMinor,
    outTryMinor,
    overdueInvoices: overdue.length,
    overdueTryMinor: overdue.reduce((sum, i) => sum + i.outstandingTryMinor, 0),
  };
}
