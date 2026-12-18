import type { Metadata } from "next";
import { Landmark } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { ImportWizard } from "@/components/finance/transactions/import-wizard";

export const metadata: Metadata = { title: "Import statement" };

export default async function ImportPage() {
  const ctx = await requireFinance();
  const ref = await loadRefData(ctx);
  const accounts = ref.accounts.filter((a) => !a.archived_at);
  return (
    <>
      <PageHeader
        title="Import statement"
        back="/finance/transactions"
        description="Upload a bank CSV (map its columns) or a KaguOS-format CSV (straight to preview), then import."
      />
      {accounts.length === 0 ? (
        <EmptyState
          icon={Landmark}
          title="Add an account first"
          hint="Imported rows belong to an account."
          action={<LinkButton href="/finance/settings/accounts/new">Add an account</LinkButton>}
        />
      ) : (
        <div className="max-w-3xl">
          <ImportWizard accounts={accounts} categories={ref.categories} />
        </div>
      )}
    </>
  );
}
