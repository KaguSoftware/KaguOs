import { AGING_BUCKETS } from "@/lib/fin/aging";
import { accountantExportRows, decimalString, toCsv } from "@/lib/fin/reports";
import { monthRange } from "@/lib/fin/readutil";
import type { ReportData, ReportKey } from "@/components/finance/reports/data";

const d = decimalString;
const BUCKET_LABEL: Record<string, string> = {
  current: "Current",
  d1_30: "1-30 days",
  d31_60: "31-60 days",
  d61_90: "61-90 days",
  d90_plus: "90+ days",
};

/** CSV-ready rows for one report. All money is TRY as plain decimals ("1234.56"). */
export function reportRows(key: ReportKey, data: ReportData): Record<string, string>[] {
  switch (key) {
    case "pnl": {
      const months = monthRange(data.from, data.to);
      const rows = data.pnl.rows.map((r) => ({
        category: r.name,
        type: r.kind,
        ...Object.fromEntries(months.map((m) => [m, d(r.byMonth[m] ?? 0)])),
        total: d(r.total),
      }));
      const tot = (label: string, pick: "income" | "expense" | "profit") => ({
        category: label,
        type: "total",
        ...Object.fromEntries(months.map((m) => [m, d(data.pnl.totals.byMonth[m]?.[pick] ?? 0)])),
        total: d(data.pnl.totals[pick]),
      });
      return [...rows, tot("Income", "income"), tot("Expenses", "expense"), tot("Profit", "profit")];
    }
    case "cashflow":
      return data.cashflow.months.flatMap((m) => [
        ...Object.entries(m.inByCategory).map(([c, v]) => ({ month: m.month, direction: "in", category: c, amount_try: d(v) })),
        ...Object.entries(m.outByCategory).map(([c, v]) => ({ month: m.month, direction: "out", category: c, amount_try: d(v) })),
        { month: m.month, direction: "net", category: "", amount_try: d(m.net) },
      ]);
    case "aging":
      return data.aging.byClient.flatMap((c) =>
        c.invoices.map((i) => ({
          client: c.name ?? "No client",
          invoice: i.internalNumber,
          due_date: i.dueDate ?? "",
          bucket: BUCKET_LABEL[i.bucket] ?? i.bucket,
          outstanding_try: d(i.outstandingTryMinor),
        }))
      ).concat(
        AGING_BUCKETS.map((b) => ({
          client: "TOTAL",
          invoice: "",
          due_date: "",
          bucket: BUCKET_LABEL[b],
          outstanding_try: d(data.aging.buckets[b]),
        }))
      );
    case "projects":
      return data.projects.map((p) => ({
        project: p.name,
        client: p.client ?? "",
        currency: p.currency,
        contract: p.contractMinor == null ? "" : d(p.contractMinor),
        invoiced: d(p.invoicedMinor),
        paid: d(p.paidMinor),
        outstanding: d(p.outstandingMinor),
        revenue_try: d(p.revenueTryMinor),
        direct_cost_try: d(p.directCostTryMinor),
        margin_try: d(p.marginTryMinor),
        margin_percent: p.marginBp == null ? "" : (p.marginBp / 100).toFixed(2),
        hours: p.hours == null ? "" : String(p.hours),
        effective_hourly_try: p.effectiveHourlyTryMinor == null ? "" : d(p.effectiveHourlyTryMinor),
      }));
    case "partners":
      return data.statement.rows.map((r) => ({
        date: r.entry.entry_date,
        partner: r.partnerName,
        entry: r.entry.kind,
        period_start: r.entry.period_start ?? "",
        period_end: r.entry.period_end ?? "",
        note: r.entry.note ?? "",
        amount_try: d(r.entry.amount_minor),
        balance_try: d(r.balanceMinor),
      }));
    case "reserve": {
      const asc = [...data.reserve.entries].filter((e) => e.status === "posted").reverse();
      let run = 0;
      return asc.map((e) => {
        run += e.amount_minor;
        return { date: e.entry_date, kind: e.kind, note: e.note ?? "", amount_try: d(e.amount_minor), balance_try: d(run) };
      });
    }
  }
}

export function reportCsv(key: ReportKey, data: ReportData): string {
  return toCsv(reportRows(key, data));
}

export function accountantCsv(month: string, data: ReportData): string {
  return toCsv(
    accountantExportRows({
      month,
      transactions: data.transactions,
      categories: data.categories,
      counterparties: data.counterparties,
      invoices: data.invoices,
      payments: data.payments,
    })
  );
}
