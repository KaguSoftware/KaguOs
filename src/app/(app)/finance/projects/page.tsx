import type { Metadata } from "next";
import { FolderKanban, Plus } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader, NavAction } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { projectProfitability } from "@/lib/fin/reports";
import {
  loadCategories,
  loadCounterparties,
  loadInvoices,
  loadPayments,
  loadProjects,
  loadTaggedTransactions,
} from "@/components/finance/revenue/data";
import { ProjectsTable, type ProjectRow } from "@/components/finance/revenue/profit-tables";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const ctx = await requireFinance();
  const [projects, counterparties, invoices, payments, transactions, categories] = await Promise.all([
    loadProjects(ctx.supabase),
    loadCounterparties(ctx.supabase),
    loadInvoices(ctx.supabase),
    loadPayments(ctx.supabase),
    loadTaggedTransactions(ctx.supabase),
    loadCategories(ctx.supabase),
  ]);

  const byId = new Map(projects.map((p) => [p.id, p]));
  const rows: ProjectRow[] = projectProfitability({
    projects,
    counterparties,
    invoices,
    payments,
    transactions,
    categories,
  })
    .map((r) => {
      const p = byId.get(r.projectId)!;
      return {
        id: r.projectId,
        name: r.name,
        client: r.client,
        status: p.status,
        archived: p.archived_at !== null,
        currency: r.currency,
        contractMinor: r.contractMinor,
        invoicedMinor: r.invoicedMinor,
        paidMinor: r.paidMinor,
        outstandingMinor: r.outstandingMinor,
        directCostTryMinor: r.directCostTryMinor,
        marginTryMinor: r.marginTryMinor,
        marginBp: r.marginBp,
        hours: r.hours,
        effectiveHourlyTryMinor: r.effectiveHourlyTryMinor,
      };
    })
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name));

  return (
    <>
      <PageHeader
        title="Projects"
        description="Profitability per project: what it brings in against what it costs."
        actions={<NavAction href="/finance/projects/new" label="New project" icon={<Plus />} />}
      />
      <div className="space-y-4">
        {rows.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface">
            <EmptyState
              icon={FolderKanban}
              title="No projects yet"
              hint="Add a project to track its contract, milestones, costs and margin."
            />
          </div>
        ) : (
          <ProjectsTable rows={rows} />
        )}
        <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
          Contract, invoiced, paid and outstanding are in the project&apos;s own currency (invoiced includes KDV). Costs and margin are TRY, before KDV, from posted transactions tagged to the project.
        </p>
      </div>
    </>
  );
}
