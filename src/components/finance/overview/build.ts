import { computeOverview } from "@/lib/fin/overview";
import { cashBalanceSeries, expensesByCategory, monthlyInOut } from "@/lib/fin/reports";
import { buildForecast } from "@/lib/fin/forecast";
import { openInvoices } from "@/lib/fin/aging";
import { addMonths, monthOf, monthRange } from "@/lib/fin/readutil";
import type { FinSettings } from "@/lib/fin/types";
import type { LedgerSnapshot } from "@/lib/fin/read/ledger";
import { CATEGORY_COLORS, OTHER_COLOR } from "./chart-colors";

const MONTH_FMT = new Intl.DateTimeFormat("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });

/** "2026-03" → "Mar 26". */
export function monthLabel(month: string): string {
  return MONTH_FMT.format(new Date(`${month}-01T00:00:00Z`));
}

const major = (minor: number) => minor / 100;

/** Pure view-model for the overview page: model in, chart-ready numbers out. */
export function buildOverviewView(today: string, settings: FinSettings, s: LedgerSnapshot) {
  const names: Record<string, string> = {};
  for (const c of s.counterparties) names[c.id] = c.name;

  const overview = computeOverview({
    today,
    settings,
    accounts: s.accounts,
    transactions: s.transactions,
    categories: s.categories,
    reserve: s.reserve,
    invoices: s.invoices,
    payments: s.payments,
    recurring: s.recurring,
    latestRates: s.latestRates,
    counterpartyNames: names,
  });

  const thisMonth = monthOf(today);
  const months = monthRange(addMonths(thisMonth, -11), thisMonth);

  const inOut = monthlyInOut(s.transactions, s.categories, months).map((m) => ({
    key: m.month,
    label: monthLabel(m.month),
    income: major(m.inTryMinor),
    expense: major(m.outTryMinor),
  }));

  const balance = cashBalanceSeries({
    accounts: s.accounts,
    transactions: s.transactions,
    latestRates: s.latestRates,
    months,
  }).map((m) => ({ label: monthLabel(m.month), balance: major(m.balanceTryMinor) }));

  // Expenses by category: the five biggest over the window keep their own
  // colour (fixed positions), the rest fold into "Other".
  const byCat = expensesByCategory(s.transactions, s.categories, months);
  const totals = new Map<string, number>();
  for (const row of byCat) {
    for (const [id, v] of Object.entries(row.byCategory)) totals.set(id, (totals.get(id) ?? 0) + v);
  }
  const catName = new Map(s.categories.map((c) => [c.id, c.name]));
  const ranked = [...totals.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const top = ranked.slice(0, CATEGORY_COLORS.length - 1);
  const series: { key: string; id: string; name: string; color: string }[] = top.map(([id], i) => ({
    key: `c${i}`,
    id,
    name: id === "uncategorized" ? "Uncategorised" : (catName.get(id) ?? "Category"),
    color: CATEGORY_COLORS[i] as string,
  }));
  const hasOther = ranked.length > top.length;
  if (hasOther) series.push({ key: "other", id: "other", name: "Other", color: OTHER_COLOR });
  const topIds = new Set(top.map(([id]) => id));
  const stack = byCat.map((row) => {
    const point: Record<string, number | string> = { label: monthLabel(row.month) };
    for (const sr of series) point[sr.key] = 0;
    for (const [id, v] of Object.entries(row.byCategory)) {
      const sr = series.find((x) => x.id === id && topIds.has(id));
      const key = sr ? sr.key : "other";
      if (key === "other" && !hasOther) continue;
      point[key] = (point[key] as number) + major(v);
    }
    return point as { label: string } & Record<string, number | string>;
  });

  const open = openInvoices(s.invoices, s.payments, s.latestRates, names);
  const forecast = buildForecast({
    today,
    months: 3,
    startingCashMinor: overview.bankTryMinor,
    recurring: s.recurring,
    pending: s.transactions.filter((t) => t.status === "pending"),
    openInvoices: open,
    deals: s.deals,
    latestRates: s.latestRates,
  });

  return {
    overview,
    inOut,
    balance,
    stack,
    stackSeries: series.map(({ key, name, color }) => ({ key, name, color })),
    forecast,
    forecastLabels: forecast.map((f) => monthLabel(f.month)),
    forecastChart: forecast.map((f) => ({
      label: monthLabel(f.month),
      best: major(f.endCash.best),
      expected: major(f.endCash.expected),
      worst: major(f.endCash.worst),
    })),
  };
}
