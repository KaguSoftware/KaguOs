import type { Metadata } from "next";
import { Inbox } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { InboxList, type InboxItem } from "@/components/finance/transactions/inbox-list";
import type { FinRecurringRule, FinTransaction } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Inbox" };

export default async function InboxPage() {
  const ctx = await requireFinance();
  const [pending, rules, ref] = await Promise.all([
    rowsOrThrow(
      ctx.supabase
        .from("fin_transactions")
        .select("*")
        .eq("status", "pending")
        .order("occurred_on", { ascending: true })
        .order("id"),
      "fin_transactions (pending)"
    ),
    rowsOrThrow(ctx.supabase.from("fin_recurring_rules").select("*"), "fin_recurring_rules"),
    loadRefData(ctx),
  ]);

  const ruleById = new Map((rules as FinRecurringRule[]).map((r) => [r.id, r]));
  const items: InboxItem[] = (pending as FinTransaction[]).map((tx) => {
    const rule = tx.recurring_rule_id ? ruleById.get(tx.recurring_rule_id) : undefined;
    return {
      id: tx.id,
      title: tx.description || rule?.description || "Pending entry",
      note: rule?.notes ?? null,
      needsVerification: rule?.needs_verification ?? false,
      direction: tx.direction === "in" ? "in" : "out",
      occurredOn: tx.occurred_on,
      amountMinor: tx.amount_minor,
      currency: tx.currency,
      amountTryMinor: tx.amount_try_minor,
      fxRate: tx.fx_rate,
      fxRateDate: tx.fx_rate_date,
      fxSource: tx.fx_source,
      accountName: ref.accounts.find((a) => a.id === tx.account_id)?.name ?? null,
      categoryName: ref.categories.find((c) => c.id === tx.category_id)?.name ?? null,
    };
  });

  return (
    <>
      <PageHeader
        title="Inbox"
        description="Recurring items waiting for you. Nothing posts until you confirm it."
      />
      <Panel>
        {items.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="All caught up"
            hint="When a recurring item falls due it lands here as pending, ready for one click."
          />
        ) : (
          <InboxList items={items} />
        )}
      </Panel>
    </>
  );
}
