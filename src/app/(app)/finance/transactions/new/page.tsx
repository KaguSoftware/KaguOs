import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { todayInIstanbul } from "@/lib/utils";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { NewTransactionForm } from "@/components/finance/transactions/new-form";

export const metadata: Metadata = { title: "New transaction" };

export default async function NewTransactionPage() {
  const ctx = await requireFinance();
  const ref = await loadRefData(ctx);
  return (
    <CreatePage title="New transaction" hint="Money in, money out, or a move between your own accounts.">
      <NewTransactionForm
        refData={{
          accounts: ref.accounts,
          categories: ref.categories,
          counterparties: ref.counterparties,
          projects: ref.projects,
          currencies: ref.currencies,
        }}
        today={todayInIstanbul()}
        defaultKdvBp={ref.settings?.default_kdv_bp ?? 2000}
      />
    </CreatePage>
  );
}
