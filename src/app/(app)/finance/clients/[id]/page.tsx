import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { InvoiceStatusChip, Money } from "@/components/finance/shell";
import { clientProfitability } from "@/lib/fin/reports";
import { formatBp, formatDateTR } from "@/lib/fin/format";
import {
  loadCategories,
  loadCounterparties,
  loadInvoices,
  loadPayments,
  loadProjects,
  loadSettings,
  loadTaggedTransactions,
} from "@/components/finance/revenue/data";
import { effectiveStatus, paidByInvoice } from "@/components/finance/revenue/calc";
import { ClientForm } from "@/components/finance/revenue/client-form";
import { ArchiveButton } from "@/components/finance/revenue/archive-button";
import { Stat } from "@/components/finance/revenue/ui";
import { todayInIstanbul } from "@/lib/dates";

export const metadata: Metadata = { title: "Client" };

export default async function ClientDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();

  const [counterparties, projects, invoices, payments, transactions, categories, settings, marketing] =
    await Promise.all([
      loadCounterparties(ctx.supabase),
      loadProjects(ctx.supabase),
      loadInvoices(ctx.supabase),
      loadPayments(ctx.supabase),
      loadTaggedTransactions(ctx.supabase),
      loadCategories(ctx.supabase),
      loadSettings(ctx.supabase),
      rowsOrThrow(ctx.supabase.from("clients").select("id, name").eq("is_demo", ctx.showcase).order("name"), "clients"),
    ]);

  const cp = counterparties.find((c) => c.id === id);
  if (!cp) notFound();

  const profit = clientProfitability({ projects, counterparties, invoices, payments, transactions, categories }).find(
    (r) => r.counterpartyId === id
  );
  const today = todayInIstanbul();
  const paid = paidByInvoice(payments);
  const mineInvoices = invoices.filter((i) => i.counterparty_id === id).slice(0, 8);
  const mineProjects = projects.filter((p) => p.counterparty_id === id);

  return (
    <>
      <PageHeader
        title={cp.name}
        text
        back="/finance/clients"
        description={cp.archived_at ? "Archived" : cp.type === "vendor" ? "Vendor" : "Client"}
        action={<ArchiveButton target="counterparty" id={cp.id} archived={cp.archived_at !== null} />}
      />
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Invoiced"><Money minor={profit?.invoicedTryMinor ?? 0} currency="TRY" /></Stat>
          <Stat label="Paid"><Money minor={profit?.paidTryMinor ?? 0} currency="TRY" /></Stat>
          <Stat label="Outstanding"><Money minor={profit?.outstandingTryMinor ?? 0} currency="TRY" /></Stat>
          <Stat label="Direct costs"><Money minor={profit?.directCostTryMinor ?? 0} currency="TRY" /></Stat>
          <Stat label="Margin" hint={profit?.marginBp != null ? formatBp(profit.marginBp) : undefined}>
            <Money minor={profit?.marginTryMinor ?? 0} currency="TRY" tone="auto" />
          </Stat>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Projects" />
            {mineProjects.length === 0 ? (
              <p className="px-4 py-6 text-sm text-faint">No projects for this client.</p>
            ) : (
              <ul>
                {mineProjects.map((p) => (
                  <li key={p.id} className="border-b border-line last:border-b-0">
                    <Link
                      href={`/finance/projects/${p.id}`}
                      className="chrome pressable-row flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-raised"
                    >
                      <span className="min-w-0 truncate text-ink">{p.name}</span>
                      {p.contract_value_minor != null && (
                        <Money minor={p.contract_value_minor} currency={p.currency ?? "TRY"} className="text-muted" />
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel>
            <PanelHeader title="Recent invoices" />
            {mineInvoices.length === 0 ? (
              <p className="px-4 py-6 text-sm text-faint">No invoices yet.</p>
            ) : (
              <ul>
                {mineInvoices.map((i) => (
                  <li key={i.id} className="border-b border-line last:border-b-0">
                    <Link
                      href={`/finance/invoices/${i.id}`}
                      className="chrome pressable-row flex items-center justify-between gap-3 px-4 py-3 text-sm hover:bg-raised"
                    >
                      <span className="min-w-0">
                        <span className="block truncate tabular-nums text-ink">{i.internal_number}</span>
                        <span className="text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
                          {formatDateTR(i.issue_date)}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        <Money minor={i.gross_minor} currency={i.currency} className="text-muted" />
                        <InvoiceStatusChip status={effectiveStatus(i, paid.get(i.id) ?? 0, today)} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel>
          <PanelHeader title="Details" />
          <div className="p-4">
            <ClientForm
              counterparty={cp}
              currencies={settings.enabled_currencies}
              marketingClients={marketing as { id: string; name: string }[]}
            />
          </div>
        </Panel>
      </div>
    </>
  );
}
