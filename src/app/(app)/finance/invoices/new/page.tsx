import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { CreatePage } from "@/components/ui/create";
import { NewInvoiceForm } from "@/components/finance/revenue/new-invoice-form";
import {
  loadCounterparties,
  loadMilestones,
  loadProjects,
  loadSettings,
} from "@/components/finance/revenue/data";
import { todayIst } from "@/components/finance/revenue/calc";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage() {
  const ctx = await requireFinance();
  const [counterparties, projects, milestones, settings] = await Promise.all([
    loadCounterparties(ctx.supabase),
    loadProjects(ctx.supabase),
    loadMilestones(ctx.supabase),
    loadSettings(ctx.supabase),
  ]);

  return (
    <CreatePage
      title="New invoice"
      hint="Record an invoice you issue through e-Fatura or e-Arşiv. KaguOS tracks it; it doesn't issue it."
      wide
    >
      <NewInvoiceForm
        counterparties={counterparties.filter((c) => !c.archived_at)}
        projects={projects
          .filter((p) => !p.archived_at)
          .map((p) => ({ id: p.id, name: p.name, counterparty_id: p.counterparty_id, currency: p.currency }))}
        milestones={milestones
          .filter((m) => m.status === "planned")
          .map((m) => ({
            id: m.id,
            fin_project_id: m.fin_project_id,
            name: m.name,
            amount_minor: m.amount_minor,
            currency: m.currency,
          }))}
        currencies={settings.enabled_currencies}
        defaultKdvBp={settings.default_kdv_bp}
        today={todayIst()}
      />
    </CreatePage>
  );
}
