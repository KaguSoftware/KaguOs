import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { CreatePage } from "@/components/ui/create";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { DealForm } from "@/components/finance/planning/deal-form";

export const metadata: Metadata = { title: "New deal" };

export default async function NewDealPage() {
  const ctx = await requireFinance();
  const ref = await loadRefData(ctx);
  return (
    <CreatePage title="New deal" hint="A sale you are working on. It joins the pipeline and the cash forecast." wide>
      <DealForm counterparties={ref.counterparties} currencies={ref.currencies} />
    </CreatePage>
  );
}
