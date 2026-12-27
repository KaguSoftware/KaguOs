import type { Metadata } from "next";
import { Users } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/finance/shell";
import { clientProfitability } from "@/lib/fin/reports";
import { convertMinor } from "@/lib/fin/money";
import {
  loadCategories,
  loadCounterparties,
  loadInvoices,
  loadLatestRates,
  loadPayments,
  loadProjects,
  loadTaggedTransactions,
} from "@/components/finance/revenue/data";
import { ClientsTable, type ClientRow } from "@/components/finance/revenue/profit-tables";
import { Stat } from "@/components/finance/revenue/ui";
import { ClientsOwePanel } from "@/components/finance/revenue/clients-owe";
import { loadSchedules } from "@/components/finance/revenue/shares-data";
import { todayIst } from "@/components/finance/revenue/calc";
import { rowsOrThrow } from "@/lib/data/query";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage() {
  const ctx = await requireFinance();
  const [counterparties, projects, invoices, payments, transactions, categories, rates, schedule, kagu] = await Promise.all([
    loadCounterparties(ctx.supabase),
    loadProjects(ctx.supabase),
    loadInvoices(ctx.supabase),
    loadPayments(ctx.supabase),
    loadTaggedTransactions(ctx.supabase),
    loadCategories(ctx.supabase),
    loadLatestRates(ctx.supabase),
    loadSchedules(ctx.supabase, null),
    rowsOrThrow(ctx.supabase.from("projects").select("id, name").eq("is_demo", ctx.showcase), "projects") as Promise<{ id: string; name: string }[]>,
  ]);

  // The client portal's schedules, named by project and, where a Finance
  // project is linked, by client.
  const cpName = new Map(counterparties.map((c) => [c.id, c.name]));
  const clientOf = new Map<string, string>();
  const finProjectOf = new Map<string, string>();
  for (const p of projects) {
    if (!p.project_id) continue;
    finProjectOf.set(p.project_id, p.id);
    const name = p.counterparty_id ? cpName.get(p.counterparty_id) : undefined;
    if (name) clientOf.set(p.project_id, name);
  }

  const profit = new Map(
    clientProfitability({ projects, counterparties, invoices, payments, transactions, categories }).map((r) => [
      r.counterpartyId,
      r,
    ])
  );

  const rows: ClientRow[] = counterparties
    .filter((c) => c.type !== "vendor")
    .map((c) => {
      const p = profit.get(c.id);
      const mine = projects.filter((x) => x.counterparty_id === c.id);
      const contract = mine.reduce((sum, x) => {
        if (!x.contract_value_minor) return sum;
        const cur = x.currency ?? "TRY";
        if (cur === "TRY") return sum + x.contract_value_minor;
        return rates[cur] ? sum + convertMinor(x.contract_value_minor, rates[cur]) : sum;
      }, 0);
      return {
        id: c.id,
        name: c.name,
        archived: c.archived_at !== null,
        projectCount: mine.length,
        contractTryMinor: contract,
        invoicedTryMinor: p?.invoicedTryMinor ?? 0,
        paidTryMinor: p?.paidTryMinor ?? 0,
        outstandingTryMinor: p?.outstandingTryMinor ?? 0,
        directCostTryMinor: p?.directCostTryMinor ?? 0,
        marginTryMinor: p?.marginTryMinor ?? 0,
        marginBp: p?.marginBp ?? null,
      };
    })
    .sort((a, b) => Number(a.archived) - Number(b.archived) || b.invoicedTryMinor - a.invoicedTryMinor || a.name.localeCompare(b.name));

  const total = (k: keyof ClientRow) => rows.reduce((s, r) => s + (r[k] as number), 0);

  return (
    <>
      <PageHeader
        title="Clients"
        description="What each client is worth: billed, collected, and what it cost to serve them."
      />
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Invoiced"><Money minor={total("invoicedTryMinor")} currency="TRY" /></Stat>
          <Stat label="Paid"><Money minor={total("paidTryMinor")} currency="TRY" /></Stat>
          <Stat label="Outstanding"><Money minor={total("outstandingTryMinor")} currency="TRY" /></Stat>
          <Stat label="Margin"><Money minor={total("marginTryMinor")} currency="TRY" tone="auto" /></Stat>
        </div>
        <ClientsOwePanel
          plans={schedule.plans}
          rows={schedule.rows}
          today={todayIst()}
          projectName={new Map(kagu.map((k) => [k.id, k.name]))}
          clientOf={clientOf}
          finProjectOf={finProjectOf}
        />
        {rows.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface">
            <EmptyState icon={Users} title="No clients yet" hint="Clients appear here once they're added as a counterparty, usually from a transaction or invoice." />
          </div>
        ) : (
          <ClientsTable rows={rows} />
        )}
        <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
          All figures in TRY. Contract values in USD or EUR are converted at the latest TCMB rate, so they move with it. Margin is revenue minus direct costs, before KDV.
        </p>
      </div>
    </>
  );
}
