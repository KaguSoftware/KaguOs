import type { Metadata } from "next";
import { requireFinance } from "@/lib/fin/access";
import { todayInIstanbul } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { CashflowChart } from "@/components/management/finance-charts-lazy";
import { loadLedgerSnapshot } from "@/lib/fin/read/ledger";
import { loadSchedules } from "@/lib/fin/read/shares";
import { openPayments } from "@/lib/fin/schedule";
import { buildOverviewView } from "@/components/finance/overview/build";
import { NeedsYou, OverviewTiles } from "@/components/finance/overview/tiles";
import { AccountsPanel, Next30Panel, RemindersPanel } from "@/components/finance/overview/lists";
import { ForecastTable } from "@/components/finance/overview/forecast-table";
import {
  BalanceChart,
  CategoryStackChart,
  ForecastChart,
} from "@/components/finance/overview/charts-lazy";
import { Landmark } from "lucide-react";

export const metadata: Metadata = { title: "Overview" };

export default async function FinanceOverviewPage() {
  const ctx = await requireFinance();
  const today = todayInIstanbul();
  const [snapshot, schedule, flagCount] = await Promise.all([
    loadLedgerSnapshot(ctx),
    loadSchedules(ctx.supabase, null),
    // Open review flags (migration findings, later Claude ones): a head count only.
    ctx.supabase
      .from("fin_review_flags")
      .select("id", { count: "exact", head: true })
      .is("resolved_at", null)
      .then((r) => {
        if (r.error) console.error("fin_review_flags:", r.error.message);
        return r.count ?? 0;
      }),
  ]);

  if (!snapshot.settings) {
    return (
      <>
        <PageHeader title="Finance" description="Company money, in one place." />
        <EmptyState
          icon={Landmark}
          title="Finance isn't set up yet"
          hint="The finance tables have no settings row. Apply the finance migrations, then reload."
        />
      </>
    );
  }

  const v = buildOverviewView(today, snapshot.settings, snapshot);
  const o = v.overview;

  // What needs a person, counted from the snapshot already in hand (no extra trip).
  const pending = snapshot.transactions.filter((t) => t.status === "pending").length;
  const overdue = snapshot.invoices.filter(
    (i) =>
      ["sent", "partially_paid", "overdue"].includes(i.status) && i.due_date !== null && i.due_date < today
  ).length;
  // Agreed payments on the client schedules: these need no invoice.
  const clientLate = openPayments(schedule.plans, schedule.rows, today).filter((p) => p.state === "overdue").length;
  const drafts = snapshot.invoices.filter((i) => i.status === "draft").length;
  const toVerify = snapshot.recurring.filter((r) => r.needs_verification).length;

  return (
    <>
      <PageHeader
        title="Finance"
        description="Everything in TRY."
      />

      {snapshot.accounts.length === 0 && (
        <div className="mb-6">
          <Panel>
            <EmptyState
              icon={Landmark}
              title="Add your first account"
              hint="Balances, the cash chart and available cash all start from an account."
              action={<LinkButton href="/finance/settings/accounts">Add an account</LinkButton>}
            />
          </Panel>
        </div>
      )}

      <div className="grid gap-6">
        <NeedsYou
          items={[
            { key: "overdue", count: overdue, label: overdue === 1 ? "invoice overdue" : "invoices overdue", href: "/finance/invoices?status=overdue", tone: "danger" },
            { key: "client-late", count: clientLate, label: clientLate === 1 ? "client payment overdue" : "client payments overdue", href: "/finance/clients", tone: "danger" },
            { key: "pending", count: pending, label: pending === 1 ? "payment to confirm" : "payments to confirm", href: "/finance/inbox" },
            { key: "drafts", count: drafts, label: drafts === 1 ? "draft invoice to send" : "draft invoices to send", href: "/finance/invoices?status=draft" },
            { key: "review", count: flagCount, label: flagCount === 1 ? "record to review" : "records to review", href: "/finance/review" },
            { key: "verify", count: toVerify, label: toVerify === 1 ? "subscription to verify" : "subscriptions to verify", href: "/finance/expenses" },
          ]}
        />

        <OverviewTiles
          availableCashTryMinor={o.availableCashTryMinor}
          bankTryMinor={o.bankTryMinor}
          reserveTryMinor={o.reserveTryMinor}
          undeclaredKdvTryMinor={o.undeclaredKdvTryMinor}
          receivablesTryMinor={o.receivablesTryMinor}
          overdueTryMinor={o.overdueTryMinor}
          inTryMinor={o.thisMonth.inTryMinor}
          outTryMinor={o.thisMonth.outTryMinor}
          profitTryMinor={o.thisMonth.profitTryMinor}
          avgBurnTryMinor={o.avgBurnTryMinor}
          runwayMonths={o.runwayMonths}
        />

        {/* What's coming, then where the money sits: the two lists you act on
            sit right under the headline, before any chart. */}
        <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          <Next30Panel items={o.next30} />
          <div className="grid content-start gap-6">
            <AccountsPanel accounts={o.accounts} />
            <RemindersPanel reminders={o.reminders} />
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Cash flow" summary="In vs out, by month" />
            <CashflowChart data={v.inOut} />
          </Panel>
          <Panel>
            <PanelHeader title="Next 3 months" summary="Cash at month-end" />
            <ForecastChart data={v.forecastChart} />
            <ForecastTable rows={v.forecast} labels={v.forecastLabels} />
          </Panel>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Panel>
            <PanelHeader title="Cash balance" summary="All accounts, month-end" />
            <BalanceChart data={v.balance} />
          </Panel>
          <Panel>
            <PanelHeader title="Spending by category" summary="By month" />
            {v.stackSeries.length === 0 ? (
              <EmptyState icon={Landmark} title="No expenses yet" hint="Posted outgoing transactions appear here, by category." />
            ) : (
              <CategoryStackChart data={v.stack} series={v.stackSeries} />
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
