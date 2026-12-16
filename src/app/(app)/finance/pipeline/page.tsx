import type { Metadata } from "next";
import { Plus } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader, NavAction } from "@/components/shell/page-header";
import { rowsOrThrow } from "@/lib/data/query";
import { getForecastData, getLatestRates } from "@/lib/fin/queries";
import { convertMinor } from "@/lib/fin/money";
import type { FinDeal } from "@/lib/fin/types";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { PipelineView } from "@/components/finance/planning/pipeline-view";

export const metadata: Metadata = { title: "Pipeline" };

export default async function PipelinePage() {
  const ctx = await requireFinance();

  const [ref, deals, forecast, rates] = await Promise.all([
    loadRefData(ctx),
    rowsOrThrow(
      ctx.supabase.from("fin_deals").select("*").order("created_at", { ascending: false }),
      "fin_deals"
    ) as Promise<FinDeal[]>,
    getForecastData(ctx.supabase, 3),
    getLatestRates(ctx.supabase),
  ]);
  if ("error" in forecast) throw new Error(`forecast: ${forecast.error}`);

  const names = Object.fromEntries(ref.counterparties.map((c) => [c.id, c.name]));

  // TRY value of every deal at today's rate (null = no rate cached yet).
  const dealTry: Record<string, number | null> = {};
  for (const d of deals) {
    if (d.amount_minor == null) dealTry[d.id] = null;
    else if (!d.currency || d.currency === "TRY") dealTry[d.id] = d.amount_minor;
    else dealTry[d.id] = rates[d.currency] ? convertMinor(d.amount_minor, rates[d.currency]) : null;
  }

  return (
    <>
      <PageHeader
        title="Pipeline"
        description="Deals by stage, and what the next three months of cash could look like."
        actions={<NavAction href="/finance/pipeline/new" label="New deal" icon={<Plus />} />}
      />
      <PipelineView
        deals={deals}
        clientNames={names}
        dealTry={dealTry}
        forecast={forecast.months}
        startingCashMinor={forecast.startingCashTryMinor}
      />
    </>
  );
}
