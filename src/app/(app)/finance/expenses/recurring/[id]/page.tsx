import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { ReviewFlagBanner } from "@/components/finance/shell/review-flags";
import type { ReviewFlagView } from "@/components/finance/shell/review-flag-titles";
import { CreatePage } from "@/components/ui/create";
import { RecurringRuleForm, RuleStatusBar } from "@/components/finance/revenue/recurring-form";
import {
  loadAccounts,
  loadCategories,
  loadCounterparties,
  loadProjects,
  loadSettings,
} from "@/components/finance/revenue/data";
import { todayIst } from "@/components/finance/revenue/calc";
import type { FinRecurringRule } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Edit recurring rule" };

export default async function EditRecurringRulePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();
  const [{ data }, accounts, categories, counterparties, projects, settings, flags] = await Promise.all([
    selectOrThrow(ctx.supabase.from("fin_recurring_rules").select("*").eq("id", id).maybeSingle(), "fin_recurring_rules"),
    loadAccounts(ctx.supabase),
    loadCategories(ctx.supabase),
    loadCounterparties(ctx.supabase),
    loadProjects(ctx.supabase),
    loadSettings(ctx.supabase),
    rowsOrThrow(
      ctx.supabase
        .from("fin_review_flags")
        .select("id, kind, note, resolved_at, resolution_note")
        .eq("record_table", "fin_recurring_rules")
        .eq("record_id", id)
        .order("created_at"),
      "fin_review_flags"
    ) as Promise<ReviewFlagView[]>,
  ]);
  if (!data) notFound();
  const rule = data as FinRecurringRule;

  return (
    <CreatePage title={rule.description} closeLabel="Done" wide>
      <div className="mb-6 space-y-3">
        {flags.map((f) => (
          <ReviewFlagBanner key={f.id} flag={f} />
        ))}
        <RuleStatusBar rule={rule} />
      </div>
      {/* Reactivating can move the next date: remount so the form doesn't save the old one back. */}
      <RecurringRuleForm
        key={String(rule.active)}
        rule={rule}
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
