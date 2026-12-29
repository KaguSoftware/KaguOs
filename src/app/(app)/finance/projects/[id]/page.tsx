import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Money, StatusChip } from "@/components/finance/shell";
import { projectProfitability } from "@/lib/fin/reports";
import { formatBp, formatDateTR } from "@/lib/fin/format";
import type { FinTransaction } from "@/lib/fin/types";
import {
  loadCategories,
  loadCounterparties,
  loadInvoices,
  loadMilestones,
  loadPayments,
  loadProjects,
  loadSettings,
  loadTaggedTransactions,
} from "@/lib/fin/read/revenue";
import { ProjectForm } from "@/components/finance/revenue/project-form";
import { MilestonesSection } from "@/components/finance/revenue/milestones-section";
import { ArchiveButton } from "@/components/finance/revenue/archive-button";
import { Stat } from "@/components/finance/revenue/ui";
import { TeamSharesSection } from "@/components/finance/revenue/team-shares-section";
import { ClientScheduleSection, type LinkCandidate } from "@/components/finance/revenue/client-schedule-section";
import { loadPartners, loadProjectPayouts, loadSchedules, loadShares } from "@/lib/fin/read/shares";
import { projectBasis, projectPayouts } from "@/lib/fin/payouts";
import { todayInIstanbul } from "@/lib/dates";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();

  const [projects, counterparties, invoices, payments, transactions, categories, milestones, settings, kagu, shares, partners, payouts, accounts] =
    await Promise.all([
      loadProjects(ctx.supabase),
      loadCounterparties(ctx.supabase),
      loadInvoices(ctx.supabase),
      loadPayments(ctx.supabase),
      loadTaggedTransactions(ctx.supabase),
      loadCategories(ctx.supabase),
      loadMilestones(ctx.supabase, id),
      loadSettings(ctx.supabase),
      rowsOrThrow(ctx.supabase.from("projects").select("id, name").eq("is_demo", ctx.showcase).order("name"), "projects"),
      loadShares(ctx.supabase, id),
      loadPartners(ctx.supabase),
      loadProjectPayouts(ctx.supabase, id),
      rowsOrThrow(ctx.supabase.from("fin_accounts").select("id, name, currency, archived_at").order("name"), "fin_accounts"),
    ]);

  const project = projects.find((p) => p.id === id);
  if (!project) notFound();

  const row = projectProfitability({ projects: [project], counterparties, invoices, payments, transactions, categories })[0];
  const clientName = counterparties.find((c) => c.id === project.counterparty_id)?.name;
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const catKind = new Map(categories.map((c) => [c.id, c.kind]));

  // Direct costs: posted outflows in expense categories tagged to this project.
  const costs = (transactions as FinTransaction[])
    .filter(
      (t) =>
        t.fin_project_id === id &&
        t.direction === "out" &&
        (t.category_id ? catKind.get(t.category_id) === "expense" : true)
    )
    .slice(0, 25);

  const currency = project.currency ?? "TRY";

  // Team shares: earned / paid / owed per person on this project.
  const basis = projectBasis(project, transactions as FinTransaction[], categories);
  const payoutRows = projectPayouts({ projectId: id, basisMinor: basis.basisMinor, shares, partners, ledger: payouts });
  const people = partners.filter((p) => p.active).map((p) => ({ id: p.id, name: p.name }));

  // Client schedule: the portal's payment plan for the linked Kagu OS project.
  const today = todayInIstanbul();
  const schedule = await loadSchedules(ctx.supabase, project.project_id ? [project.project_id] : []);
  const linked = new Set(schedule.rows.map((r) => r.fin_transaction_id).filter(Boolean));
  const reversed = new Set((transactions as FinTransaction[]).map((t) => t.reverses_id).filter(Boolean));
  const candidates: LinkCandidate[] = (transactions as FinTransaction[])
    .filter(
      (t) =>
        t.direction === "in" &&
        !t.reverses_id &&
        !reversed.has(t.id) &&
        !linked.has(t.id) &&
        (t.fin_project_id === id || (!t.fin_project_id && project.counterparty_id != null && t.counterparty_id === project.counterparty_id))
    )
    .map((t) => ({ id: t.id, occurred_on: t.occurred_on, amount_minor: t.amount_minor, currency: t.currency, description: t.description }));
  const kaguName = (kagu as { id: string; name: string }[]).find((k) => k.id === project.project_id)?.name ?? null;

  return (
    <>
      <PageHeader
        title={project.name}
        text
        back="/finance/projects"
        description={[clientName, project.status].filter(Boolean).join(" · ")}
        action={<ArchiveButton target="project" id={project.id} archived={project.archived_at !== null} />}
      />
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Contract">
            {project.contract_value_minor == null ? "-" : <Money minor={project.contract_value_minor} currency={currency} />}
          </Stat>
          <Stat label="Invoiced"><Money minor={row.invoicedMinor} currency={currency} /></Stat>
          <Stat label="Paid"><Money minor={row.paidMinor} currency={currency} /></Stat>
          <Stat label="Direct costs" hint="TRY"><Money minor={row.directCostTryMinor} currency="TRY" /></Stat>
          <Stat
            label="Margin"
            hint={[
              row.marginBp != null ? formatBp(row.marginBp) : null,
              row.effectiveHourlyTryMinor != null ? `${row.effectiveHourlyTryMinor / 100} ₺/h` : null,
            ]
              .filter(Boolean)
              .join(" · ") || "TRY"}
          >
            <Money minor={row.marginTryMinor} currency="TRY" tone="auto" />
          </Stat>
        </div>

        <MilestonesSection
          projectId={project.id}
          projectCurrency={project.currency}
          currencies={settings.enabled_currencies}
          milestones={milestones}
        />

        <ClientScheduleSection
          finProjectId={project.id}
          workProjectId={project.project_id}
          workProjectName={kaguName}
          plans={schedule.plans}
          rows={schedule.rows}
          today={today}
          accounts={accounts as { id: string; name: string; currency: string; archived_at: string | null }[]}
          candidates={candidates}
        />

        <TeamSharesSection
          projectId={project.id}
          basis={basis}
          rows={payoutRows}
          people={people}
          shares={shares.map((s) => ({ partner_id: s.partner_id, share_bp: s.share_bp, active: s.active, notes: s.notes }))}
          payouts={payouts}
        />

        <Panel>
          <PanelHeader title="Costs" summary="Posted expenses tagged to this project" />
          {costs.length === 0 ? (
            <p className="px-4 py-6 text-sm text-faint">No costs tagged to this project yet.</p>
          ) : (
            <ul>
              {costs.map((t) => (
                <li key={t.id} className="border-b border-line last:border-b-0">
                  <Link
                    href={`/finance/transactions/${t.id}`}
                    className="chrome pressable-row grid grid-cols-[1fr_auto] gap-x-4 px-4 py-3 text-sm hover:bg-raised"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{t.description || "Expense"}</span>
                      <span className="text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
                        {formatDateTR(t.occurred_on)}
                        {t.category_id ? ` · ${catName.get(t.category_id) ?? ""}` : ""}
                      </span>
                    </span>
                    <span className="text-right">
                      <Money minor={t.amount_minor} currency={t.currency} />
                      {t.currency !== "TRY" && t.amount_try_minor != null && (
                        <span className="block text-[calc(12px*var(--text-scale,1))] text-faint">
                          <Money minor={t.amount_try_minor} currency="TRY" />
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Details" action={project.archived_at ? <StatusChip>Archived</StatusChip> : null} />
          <div className="p-4">
            <ProjectForm
              project={project}
              counterparties={counterparties}
              kaguProjects={kagu as { id: string; name: string }[]}
              currencies={settings.enabled_currencies}
            />
          </div>
        </Panel>
      </div>
    </>
  );
}
