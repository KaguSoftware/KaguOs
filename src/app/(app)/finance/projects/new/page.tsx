import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { CreatePage } from "@/components/ui/create";
import { ProjectForm } from "@/components/finance/revenue/project-form";
import { loadCounterparties, loadSettings } from "@/components/finance/revenue/data";

export const metadata: Metadata = { title: "New project" };

export default async function NewProjectPage() {
  const ctx = await requireFinance();
  const [counterparties, settings, kagu] = await Promise.all([
    loadCounterparties(ctx.supabase),
    loadSettings(ctx.supabase),
    rowsOrThrow(ctx.supabase.from("projects").select("id, name").eq("is_demo", ctx.showcase).order("name"), "projects"),
  ]);
  return (
    <CreatePage
      title="New project"
      hint="Track a project's contract, milestones, costs and margin. Link it to the work project, or keep it standalone."
      wide
    >
      <ProjectForm
        counterparties={counterparties}
        kaguProjects={kagu as { id: string; name: string }[]}
        currencies={settings.enabled_currencies}
      />
    </CreatePage>
  );
}
