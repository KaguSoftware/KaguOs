import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/fin/access";
import { selectOrThrow } from "@/lib/data/query";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { AccountForm } from "@/components/finance/settings/account-form";
import type { FinAccount } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Edit account" };

export default async function EditAccountPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireFinance();
  const [{ data }, ref] = await Promise.all([
    selectOrThrow(ctx.supabase.from("fin_accounts").select("*").eq("id", id).maybeSingle(), "fin_accounts"),
    loadRefData(ctx),
  ]);
  if (!data) notFound();
  return (
    <CreatePage title="Edit account">
      <AccountForm account={data as FinAccount} currencies={ref.currencies} />
    </CreatePage>
  );
}
