import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { CreatePage } from "@/components/ui/create";
import { RecurringRuleForm } from "@/components/finance/revenue/recurring-form";
import {
  loadAccounts,
  loadCategories,
  loadCounterparties,
  loadProjects,
  loadSettings,
} from "@/components/finance/revenue/data";
import { todayIst } from "@/components/finance/revenue/calc";

export const metadata: Metadata = { title: "New recurring rule" };

export default async function NewRecurringRulePage() {
  const ctx = await requireFinance();
  const [accounts, categories, counterparties, projects, settings] = await Promise.all([
    loadAccounts(ctx.supabase),
    loadCategories(ctx.supabase),
    loadCounterparties(ctx.supabase),
    loadProjects(ctx.supabase),
    loadSettings(ctx.supabase),
  ]);
  return (
    <CreatePage
      title="New recurring rule"
      hint="A subscription or retainer that repeats. Each occurrence waits in the inbox for your confirmation; nothing posts by itself."
      wide
    >
      <RecurringRuleForm
        accounts={accounts}
        categories={categories}
        counterparties={counterparties}
        projects={projects}
        currencies={settings.enabled_currencies}
        defaultKdvBp={settings.default_kdv_bp}
        today={todayIst()}
      />
    </CreatePage>
  );
}
