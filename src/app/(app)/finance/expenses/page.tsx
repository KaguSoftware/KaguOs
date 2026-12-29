import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Repeat } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { allRowsOrThrow } from "@/lib/data/query";
import { PageHeader, NavAction } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { ExportButton } from "@/components/ui/export-button";
import { decimalString } from "@/lib/fin/reports";
import { Money, StatusChip } from "@/components/finance/shell";
import { classifyPosted, txTry } from "@/lib/fin/readutil";
import { convertMinor } from "@/lib/fin/money";
import { formatDateTR, formatMoney } from "@/lib/fin/format";
import type { ExpenseGroup, FinTransaction } from "@/lib/fin/types";
import { EXPENSE_GROUP_HINT, EXPENSE_GROUP_LABEL, EXPENSE_GROUP_ORDER, groupResolver } from "@/lib/fin/groups";
import {
  loadCategories,
  loadLatestRates,
  loadProjects,
  loadRecurringRules,
} from "@/lib/fin/read/revenue";
import { ExpenseRange } from "@/components/finance/revenue/expense-range";
import { RowLink, Stat } from "@/components/finance/revenue/ui";
import { todayInIstanbul } from "@/lib/dates";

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
  const today = todayInIstanbul();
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
  const groupOf = groupResolver(categories);
  const zero = (): Record<ExpenseGroup, number> => ({ company_fee: 0, subscription: 0, other: 0 });
  // Spent in range per group, split by whether the row came from a recurring rule.
  const groupRecurring = zero();
  const groupOneOff = zero();
  const byCat = new Map<string, number>();
  const byProject = new Map<string, number>();
  let total = 0;
  let recurringSpent = 0;
  for (const c of expenses) {
    const v = c.sign * txTry(c.tx);
    total += v;
    const g = groupOf(c.categoryId);
    if (c.tx.recurring_rule_id) {
      groupRecurring[g] += v;
      recurringSpent += v;
    } else {
      groupOneOff[g] += v;
    }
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
  const groupYearly = zero();
  for (const r of outRules) groupYearly[groupOf(r.category_id)] += yearlyTry(r) ?? 0;
  const uncategorisedRules = outRules.filter((r) => !r.category_id).length;
  const needsCheck = rules.filter((r) => r.needs_verification && r.active).length;
  // Active charges first, soonest first. Stopped ones fold away behind a link:
  // mixed in, their yearly cost read as money still going out.
  const showInactive = sp.inactive === "1";
  const inactiveCount = rules.length - activeRules.length;
  const sorted = (showInactive ? [...rules] : activeRules).sort(
    (a, b) => Number(b.active) - Number(a.active) || a.next_date.localeCompare(b.next_date)
  );
  const sections = EXPENSE_GROUP_ORDER.map((g) => {
    const list = sorted.filter((r) => r.direction === "out" && groupOf(r.category_id) === g);
    return { key: g as string, title: EXPENSE_GROUP_LABEL[g], rules: list, yearly: groupYearly[g] };
  });
  const incoming = sorted.filter((r) => r.direction === "in");
  if (incoming.length > 0) sections.push({ key: "in", title: "Incoming", rules: incoming, yearly: 0 });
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
          <Stat label="Spent in range" hint={`TRY, KDV included · ${formatMoney(recurringSpent, "TRY")} recurring, ${formatMoney(total - recurringSpent, "TRY")} one-off`}><Money minor={total} currency="TRY" /></Stat>
          <Stat label="Recurring per year" hint={`${outRules.length} active outgoing`}><Money minor={yearlyTotal} currency="TRY" /></Stat>
          {/* Only when there is something to check: a "0" tile is a figure with nothing to say. */}
          {needsCheck > 0 && <Stat label="To verify" hint="Subscriptions flagged as unsure">{needsCheck}</Stat>}
        </div>

        <ExpenseRange today={today} from={from} to={to} />

        <Panel>
          <PanelHeader title="By group" summary="Spent in this range, and what the recurring charges add up to over a year" />
          <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_1fr] gap-x-4 border-b border-line px-4 py-2 text-[calc(11px*var(--text-scale,1))] font-medium tracking-wide text-faint uppercase md:grid">
            <span>Group</span>
            <span className="text-right">Spent</span>
            <span className="text-right">Recurring</span>
            <span className="text-right">One-off</span>
            <span className="text-right">Recurring per year</span>
          </div>
          <ul>
            {EXPENSE_GROUP_ORDER.map((g) => (
              <li
                key={g}
                className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 text-sm last:border-b-0 md:grid-cols-[1.6fr_1fr_1fr_1fr_1fr] md:items-center"
              >
                <div className="col-span-2 min-w-0 md:col-span-1">
                  <p className="font-medium text-ink">{EXPENSE_GROUP_LABEL[g]}</p>
                  <p className="text-[calc(12px*var(--text-scale,1))] text-faint">{EXPENSE_GROUP_HINT[g]}</p>
                </div>
                <p className="md:text-right"><span className="text-faint md:hidden">Spent </span><Money minor={groupRecurring[g] + groupOneOff[g]} currency="TRY" /></p>
                <p className="text-right"><span className="text-faint md:hidden">Recurring </span><Money minor={groupRecurring[g]} currency="TRY" /></p>
                <p className="md:text-right"><span className="text-faint md:hidden">One-off </span><Money minor={groupOneOff[g]} currency="TRY" /></p>
                <p className="text-right"><span className="text-faint md:hidden">Per year </span><Money minor={groupYearly[g]} currency="TRY" /></p>
              </li>
            ))}
          </ul>
          <p className="border-t border-line px-4 py-2 text-[calc(12px*var(--text-scale,1))] text-faint">
            A payment counts as recurring when it was posted from a subscription. The group comes from its category
            {" "}(<Link href="/finance/settings/categories" className="underline-offset-2 hover:underline">set it here</Link>); uncategorised spending counts as other.
          </p>
        </Panel>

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
            summary={
              uncategorisedRules > 0
                ? `Grouped by what they're for · ${uncategorisedRules} with no category count as other`
                : "Grouped by what they're for"
            }
            action={
              <div className="flex items-center gap-3">
                {inactiveCount > 0 && (
                  <Link
                    href={inactiveHref(!showInactive)}
                    scroll={false}
                    className="text-[calc(13px*var(--text-scale,1))] text-muted underline-offset-2 hover:text-ink hover:underline"
                  >
                    {showInactive ? "Hide stopped" : `Show ${inactiveCount} stopped`}
                  </Link>
                )}
                {rules.length > 0 && (
                  <ExportButton
                    filename="kagu-recurring.csv"
                    columns={["Description", "Direction", "Amount", "Currency", "Every", "Next", "Category", "Active"]}
                    rows={rules.map((r) => [
                      r.description,
                      r.direction,
                      decimalString(r.amount_minor),
                      r.currency,
                      r.interval === "custom" ? `${r.interval_months} months` : r.interval,
                      r.active ? r.next_date : "",
                      (r.category_id && catName.get(r.category_id)) || "",
                      r.active ? "yes" : "no",
                    ])}
                  />
                )}
              </div>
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
              {sections.filter((sec) => sec.rules.length > 0).map((sec) => (
                <section key={sec.key}>
                  <header className="flex items-baseline justify-between gap-3 border-b border-line bg-raised/50 px-4 py-1.5 text-[calc(12px*var(--text-scale,1))]">
                    <span className="font-medium text-muted">{sec.title}</span>
                    {sec.key !== "in" && (
                      <span className="text-faint">
                        <Money minor={sec.yearly} currency="TRY" /> a year
                      </span>
                    )}
                  </header>
              {sec.rules.map((r) => {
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
                        {(r.category_id && catName.get(r.category_id)) || "No category"} ·{" "}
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
                </section>
              ))}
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
