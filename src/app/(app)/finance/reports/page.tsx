import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { PageHeader } from "@/components/shell/page-header";
import { todayInIstanbul } from "@/lib/utils";
import { formatBp } from "@/lib/fin/format";
import { getSettings } from "@/lib/fin/queries";
import { addMonths } from "@/lib/fin/readutil";
import { isMonth, loadReportData, reportSummary, REPORT_KEYS, type ReportKey } from "@/components/finance/reports/data";
import { ReportsView } from "@/components/finance/reports/reports-view";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; tab?: string }>;
}) {
  const ctx = await requireFinance();
  const sp = await searchParams;
  const today = todayInIstanbul();

  const thisMonth = today.slice(0, 7);
  let from = isMonth(sp.from) ? sp.from : addMonths(thisMonth, -5);
  let to = isMonth(sp.to) ? sp.to : thisMonth;
  if (from > to) [from, to] = [to, from];
  if (addMonths(from, 36) < to) from = addMonths(to, -35); // keep tables readable
  const tab: ReportKey = (REPORT_KEYS as readonly string[]).includes(sp.tab ?? "") ? (sp.tab as ReportKey) : "pnl";

  const [data, settings] = await Promise.all([
    loadReportData(ctx.supabase, from, to, today),
    getSettings(ctx.supabase),
  ]);

  return (
    <>
      <PageHeader
        title="Reports"
        description="Management accounting, not the official books. Amounts in TRY."
      />
      <ReportsView
        key={`${from}-${to}`}
        data={reportSummary(data)}
        initialTab={tab}
        today={today}
        reservePercent={formatBp(settings?.tax_reserve_bp ?? 2500)}
      />
    </>
  );
}
