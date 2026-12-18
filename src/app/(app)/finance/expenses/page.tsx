import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Repeat } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { allRowsOrThrow } from "@/lib/data/query";
import { PageHeader, NavAction } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { Money, StatusChip } from "@/components/finance/shell";
import { classifyPosted, txTry } from "@/lib/fin/readutil";
import { convertMinor } from "@/lib/fin/money";
import { formatDateTR } from "@/lib/fin/format";
import type { FinTransaction } from "@/lib/fin/types";
import {
  loadCategories,
  loadLatestRates,
  loadProjects,
  loadRecurringRules,
} from "@/components/finance/revenue/data";
import { todayIst } from "@/components/finance/revenue/calc";
import { ExpenseRange } from "@/components/finance/revenue/expense-range";
import { RowLink, Stat } from "@/components/finance/revenue/ui";

export const metadata: Metadata = { title: "Expenses" };

type Search = { from?: string; to?: string; inactive?: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;

function BreakdownList({ rows, total }: { rows: { key: string; name: string; minor: number }[]; total: number }) {
  if (rows.length === 0) return <p className="px-4 py-6 text-sm text-faint">No expenses in this range.</p>;
  return (
    <ul>
      {rows.map((r) => (
        <li key={r.key} className="border-b border-line px-4 py-2.5 last:border-b-0">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-ink">{r.name}</span>
            <Money minor={r.minor} currency="TRY" />
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-raised" aria-hidden>
            <div
              className="h-full rounded-full"
              style={{ backgroundColor: "oklch(0.55 0.16 25)", width: `${total > 0 ? Math.max(0, Math.min(100, (r.minor / total) * 100)) : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export default async function ExpensesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const ctx = await requireFinance();
  const sp = await searchParams;
  const today = todayIst();
  const from = sp.from && ISO.test(sp.from) ? sp.from : `${today.slice(0, 7)}-01`;
  const to = sp.to && ISO.test(sp.to) ? sp.to : today;

  const [transactions, categories, projects, rules, rates] = await Promise.all([
    allRowsOrThrow(
      (a, b) =>
        ctx.supabase
          .from("fin_transactions")
          .select("*", { count: "exact" })
          .eq("status", "posted")
          .gte("occurred_on", from)
          .lte("occurred_on", to)
          .order("occurred_on", { ascending: false })
          .order("id")
          .range(a, b),
      "fin_transactions (range)"
    ) as Promise<FinTransaction[]>,
    loadCategories(ctx.supabase),
    loadProjects(ctx.supabase),
    loadRecurringRules(ctx.supabase),
    loadLatestRates(ctx.supabase),
  ]);

  const expenses = classifyPosted(transactions, categories).filter((c) => c.kind === "expense");
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const projName = new Map(projects.map((p) => [p.id, p.name]));
  const byCat = new Map<string, number>();
  const byProject = new Map<string, number>();
  let total = 0;
  for (const c of expenses) {
    const v = c.sign * txTry(c.tx);
    total += v;
    byCat.set(c.categoryId, (byCat.get(c.categoryId) ?? 0) + v);
    const pk = c.tx.fin_project_id ?? "none";
    byProject.set(pk, (byProject.get(pk) ?? 0) + v);
  }
  const catRows = [...byCat]
    .map(([key, minor]) => ({ key, name: catName.get(key) ?? "Uncategorised", minor }))
    .sort((a, b) => b.minor - a.minor);
  const projRows = [...byProject]
    .map(([key, minor]) => ({ key, name: projName.get(key) ?? "No project", minor }))
    .sort((a, b) => b.minor - a.minor);

  // Recurring: yearly cost = amount x 12 / months-per-charge, in TRY at the latest rate.
  const yearlyTry = (r: (typeof rules)[number]): number | null => {
    const step = r.interval === "monthly" ? 1 : r.interval === "yearly" ? 12 : Math.max(1, r.interval_months);
    const yearly = Math.round((r.amount_minor * 12) / step);
    if (r.currency === "TRY") return yearly;
    return rates[r.currency] ? convertMinor(yearly, rates[r.currency]) : null;
  };
  const activeRules = rules.filter((r) => r.active);
  const outRules = activeRules.filter((r) => r.direction === "out");
  const yearlyTotal = outRules.reduce((s, r) => s + (yearlyTry(r) ?? 0), 0);
  const needsCheck = rules.filter((r) => r.needs_verification && r.active).length;
  // Active charges first, soonest first. Stopped ones fold away behind a link:
  // mixed in, their yearly cost read as money still going out.
  const showInactive = sp.inactive === "1";
  const inactiveCount = rules.length - activeRules.length;
  const sorted = (showInactive ? [...rules] : activeRules).sort(
    (a, b) => Number(b.active) - Number(a.active) || a.next_date.localeCompare(b.next_date)
  );
  const inactiveHref = (on: boolean) => {
    const q = new URLSearchParams();
    if (sp.from) q.set("from", from);
    if (sp.to) q.set("to", to);
    if (on) q.set("inactive", "1");
    const s = q.toString();
    return s ? `/finance/expenses?${s}` : "/finance/expenses";
  };

  return (
    <>
      <PageHeader
        title="Expenses"
        description="Where the money goes, and what you've committed to paying."
        actions={<NavAction href="/finance/expenses/recurring/new" label="New subscription" icon={<Plus />} />}
      />
      <div className="space-y-6">
        <div className={needsCheck > 0 ? "grid grid-cols-2 gap-3 lg:grid-cols-3" : "grid grid-cols-2 gap-3"}>
          <Stat label="Spent in range" hint="TRY, KDV included"><Money minor={total} currency="TRY" /></Stat>
          <Stat label="Recurring per year" hint={`${outRules.length} active outgoing`}><Money minor={yearlyTotal} currency="TRY" /></Stat>
          {/* Only when there is something to check: a "0" tile is a figure with nothing to say. */}
          {needsCheck > 0 && <Stat label="To verify" hint="Subscriptions flagged as unsure">{needsCheck}</Stat>}
        </div>

        <ExpenseRange today={today} from={from} to={to} />

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="By category" />
            <BreakdownList rows={catRows} total={Math.max(...catRows.map((r) => r.minor), 0)} />
          </Panel>
          <Panel>
            <PanelHeader title="By project" />
            <BreakdownList rows={projRows} total={Math.max(...projRows.map((r) => r.minor), 0)} />
          </Panel>
        </div>

        <Panel>
          <PanelHeader
            title="Recurring"
            summary="Subscriptions and repeating charges"
            action={
              inactiveCount > 0 ? (
                <Link
                  href={inactiveHref(!showInactive)}
                  scroll={false}
                  className="text-[calc(13px*var(--text-scale,1))] text-muted underline-offset-2 hover:text-ink hover:underline"
                >
                  {showInactive ? "Hide stopped" : `Show ${inactiveCount} stopped`}
                </Link>
              ) : undefined
            }
          />
          {sorted.length > 0 && (
            <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr] gap-x-4 border-b border-line px-4 py-2 text-[calc(11px*var(--text-scale,1))] font-medium tracking-wide text-faint uppercase md:grid">
              <span>Charge</span>
              <span className="text-right">Amount</span>
              <span>Next</span>
              <span className="text-right">Per year, TRY</span>
            </div>
          )}
          {sorted.length === 0 ? (
            <EmptyState
              icon={Repeat}
              title="No recurring charges yet"
              hint="Add the subscriptions you pay so they show up in the forecast."
              action={<LinkButton href="/finance/expenses/recurring/new">Add one</LinkButton>}
            />
          ) : (
            <div>
              {sorted.map((r) => {
                const yearly = yearlyTry(r);
                return (
                  <RowLink
                    key={r.id}
                    href={`/finance/expenses/recurring/${r.id}`}
                    className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 md:grid-cols-[1.6fr_1fr_1fr_1fr] md:items-center"
                  >
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 text-sm font-medium text-ink">
                        <span className="truncate">{r.description}</span>
                        {r.needs_verification && <StatusChip tone="amber">Verify amount</StatusChip>}
                        {!r.active && <StatusChip tone="faint">Stopped</StatusChip>}
                      </p>
                      <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
                        {r.direction === "in" ? "Incoming" : "Outgoing"} ·{" "}
                        {r.interval === "custom" ? `every ${r.interval_months} months` : r.interval}
                      </p>
                    </div>
                    <p className="text-right text-sm"><Money minor={r.amount_minor} currency={r.currency} /></p>
                    <p className="text-sm tabular-nums text-muted max-md:col-span-1">
                      <span className="text-faint md:hidden">Next </span>
                      {r.active ? formatDateTR(r.next_date) : "-"}
                    </p>
                    <p className="text-right text-sm max-md:text-left">
                      <span className="text-faint md:hidden">Yearly </span>
                      {!r.active ? <span className="text-faint">-</span> : yearly === null ? <span className="text-faint">No rate</span> : <Money minor={yearly} currency="TRY" />}
                    </p>
                  </RowLink>
                );
              })}
            </div>
          )}
        </Panel>
        <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
          Yearly cost converts foreign currencies at the latest TCMB rate.{" "}
          <Link href="/finance/inbox" className="underline-offset-2 hover:underline">Pending items</Link> are never posted automatically.
        </p>
      </div>
    </>
  );
}
