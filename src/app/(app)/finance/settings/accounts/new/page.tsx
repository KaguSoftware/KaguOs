import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { AccountForm } from "@/components/finance/settings/account-form";

export const metadata: Metadata = { title: "New account" };

export default async function NewAccountPage() {
  const ctx = await requireFinance();
  const ref = await loadRefData(ctx);
  return (
    <CreatePage title="New account" hint="A bank account, cash box, card or payment provider.">
      <AccountForm currencies={ref.currencies} />
    </CreatePage>
  );
}
