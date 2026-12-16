import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/fin/access";
import { selectOrThrow } from "@/lib/data/query";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { DealForm } from "@/components/finance/planning/deal-form";
import type { FinDeal } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Edit deal" };

export default async function EditDealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();
  const [{ data: deal }, ref] = await Promise.all([
    selectOrThrow(ctx.supabase.from("fin_deals").select("*").eq("id", id).maybeSingle(), "fin_deals"),
    loadRefData(ctx),
  ]);
  if (!deal) notFound();
  return (
    <CreatePage title="Edit deal" wide>
      <DealForm counterparties={ref.counterparties} currencies={ref.currencies} deal={deal as FinDeal} />
    </CreatePage>
  );
}
