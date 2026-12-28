import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader, NavAction } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { Receipt } from "lucide-react";
import { Money } from "@/components/finance/shell";
import { buildAging, creditSalesTry, dso, openInvoices } from "@/lib/fin/aging";
import {
  loadCounterparties,
  loadInvoices,
  loadLatestRates,
  loadPayments,
  nameMap,
} from "@/components/finance/revenue/data";
import { effectiveStatus, kurByInvoice, paidByInvoice } from "@/components/finance/revenue/calc";
import { AgingPanel } from "@/components/finance/revenue/aging-panel";
import { KurFarkiPanel } from "@/components/finance/revenue/kur-farki-panel";
import { InvoiceFilters } from "@/components/finance/revenue/invoice-filters";
import { InvoiceTable, type InvoiceRow } from "@/components/finance/revenue/invoice-table";
import { Stat } from "@/components/finance/revenue/ui";
import { todayInIstanbul } from "@/lib/dates";

export const metadata: Metadata = { title: "Invoices" };

type Search = { status?: string; client?: string; from?: string; to?: string };

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Search> }) {
  const ctx = await requireFinance();
  const filters = await searchParams;
  const today = todayInIstanbul();

  const [invoices, payments, counterparties, rates] = await Promise.all([
    loadInvoices(ctx.supabase),
    loadPayments(ctx.supabase),
    loadCounterparties(ctx.supabase),
    loadLatestRates(ctx.supabase),
  ]);
  const names = nameMap(counterparties);

  const paid = paidByInvoice(payments);
  const kur = kurByInvoice(payments);
  const all: InvoiceRow[] = invoices.map((invoice) => {
    const paidMinor = paid.get(invoice.id) ?? 0;
    return {
      invoice,
      status: effectiveStatus(invoice, paidMinor, today),
      outstandingMinor: invoice.gross_minor - paidMinor,
      kurFarkiTryMinor: kur.get(invoice.id) ?? 0,
      clientName: invoice.counterparty_id ? (names[invoice.counterparty_id] ?? null) : null,
    };
  });

  // Aging and DSO describe the whole book, not the filtered view.
  const aging = buildAging(openInvoices(invoices, payments, rates, names), today);
  const overdueTry = aging.totalTryMinor - aging.buckets.current;
  const dsoDays = dso({
    receivablesTryMinor: aging.totalTryMinor,
    creditSalesTryMinor: creditSalesTry(invoices, today, 90, rates),
    days: 90,
  });
  const kurNet = [...kur.values()].reduce((s, v) => s + v, 0);

  const rows = all.filter(
    (r) =>
      (!filters.status || r.status === filters.status) &&
      (!filters.client || r.invoice.counterparty_id === filters.client) &&
      (!filters.from || r.invoice.issue_date >= filters.from) &&
      (!filters.to || r.invoice.issue_date <= filters.to)
  );

  return (
    <>
      <PageHeader
        title="Invoices"
        description="What you've billed, what's still owed and how late it is."
        // Empty book: the empty state carries the one "New invoice" button.
        actions={all.length === 0 ? undefined : <NavAction href="/finance/invoices/new" label="New invoice" icon={<Plus />} />}
      />
      {all.length === 0 ? (
        // Nothing billed yet: four zero tiles and two empty panels would only
        // say "nothing" six times. One empty state, one action.
        <div className="rounded-lg border border-line bg-surface">
          <EmptyState
            icon={Receipt}
            title="No invoices yet"
            hint="Record the invoices you issue through e-Fatura / e-Arşiv, and what's owed and overdue shows up here."
            action={<LinkButton href="/finance/invoices/new">New invoice</LinkButton>}
          />
        </div>
      ) : (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Receivables">
            <Money minor={aging.totalTryMinor} currency="TRY" />
          </Stat>
          <Stat label="Overdue">
            <Money minor={overdueTry} currency="TRY" />
          </Stat>
          <Stat label="DSO, last 90 days" hint="Days to get paid">
            <span className="tabular-nums">{dsoDays === null ? "-" : `${dsoDays.toLocaleString("en", { maximumFractionDigits: 1 })} days`}</span>
          </Stat>
          <Stat label="Kur farkı, net" hint="Gain minus loss, all payments">
            <Money minor={kurNet} currency="TRY" signed tone="auto" />
          </Stat>
        </div>

        <section className="space-y-3">
          <InvoiceFilters clients={counterparties.map((c) => ({ id: c.id, name: c.name }))} />
          {rows.length === 0 ? (
            <div className="rounded-lg border border-line bg-surface">
              <EmptyState
                icon={Receipt}
                title={all.length === 0 ? "No invoices yet" : "No invoices match these filters"}
                hint={
                  all.length === 0
                    ? "Record the invoices you issue through e-Fatura / e-Arşiv to track what's owed."
                    : "Clear a filter to see more."
                }
              />
            </div>
          ) : (
            <InvoiceTable rows={rows} />
          )}
        </section>

        {/* The list is what you open this page for; the analysis sits under it. */}
        <AgingPanel aging={aging} />
        {payments.length > 0 && <KurFarkiPanel invoices={invoices} payments={payments} names={names} limit={5} />}
      </div>
      )}
    </>
  );
}
