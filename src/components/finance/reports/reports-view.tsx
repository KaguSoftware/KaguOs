"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Panel } from "@/components/ui/panel";
import { TabStrip } from "@/components/ui/tab-strip";
import { Dropdown } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { ExportCsvButton } from "@/components/finance/reports/export-button";
import { ReservePanel } from "@/components/finance/reports/reserve-panel";
import {
  AgingTable,
  CashflowTable,
  PartnerStatementTable,
  PnlTable,
  ProjectsTable,
} from "@/components/finance/reports/report-tables";
import type { ReportKey, ReportSummary } from "@/lib/fin/read/reports";
import { recentMonths } from "@/components/finance/planning/months";


const TABS: { key: ReportKey; label: string; ranged: boolean }[] = [
  { key: "pnl", label: "Monthly P&L", ranged: true },
  { key: "cashflow", label: "Cash flow", ranged: true },
  { key: "aging", label: "AR aging", ranged: false },
  { key: "projects", label: "Project profit", ranged: false },
  { key: "partners", label: "Partner statement", ranged: true },
  { key: "reserve", label: "Tax reserve", ranged: false },
];

export function ReportsView({
  data,
  initialTab,
  today,
  reservePercent,
}: {
  data: ReportSummary;
  initialTab: ReportKey;
  today: string;
  reservePercent: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [tab, setTab] = useState<ReportKey>(initialTab);
  const [accountantMonth, setAccountantMonth] = useState(today.slice(0, 7));
  const months = recentMonths(today, 36);
  const current = TABS.find((t) => t.key === tab)!;

  function setRange(from: string, to: string) {
    startTransition(() => router.replace(`${pathname}?from=${from}&to=${to}&tab=${tab}`, { scroll: false }));
  }
  function selectTab(next: ReportKey) {
    setTab(next);
    window.history.replaceState(null, "", `${pathname}?from=${data.from}&to=${data.to}&tab=${next}`);
  }

  const q = `from=${data.from}&to=${data.to}`;
  const rangeLabel = data.from === data.to ? data.from : `${data.from}_${data.to}`;

  return (
    <div className="space-y-4">
      <TabStrip tabs={TABS} active={tab} onSelect={selectTab} ariaLabel="Reports" className="mb-0" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        {/* Always rendered: tabs that ignore the range just dim it, so nothing moves. */}
        <div className={cn("flex items-end gap-3 transition-opacity duration-150 max-sm:w-full max-sm:*:min-w-0 max-sm:*:flex-1", !current.ranged && "pointer-events-none opacity-40")} aria-disabled={!current.ranged}>
          <Field label="From" htmlFor="rep-from">
            <Dropdown id="rep-from" value={data.from} onChange={(v) => setRange(v, v > data.to ? v : data.to)} options={months} searchThreshold={0} disabled={!current.ranged} className="w-full sm:w-40" />
          </Field>
          <Field label="To" htmlFor="rep-to">
            <Dropdown id="rep-to" value={data.to} onChange={(v) => setRange(v < data.from ? v : data.from, v)} options={months} searchThreshold={0} disabled={!current.ranged} className="w-full sm:w-40" />
          </Field>
        </div>
        <ExportCsvButton
          href={`/finance/reports/export/${tab}?${q}`}
          filename={`kagu-${tab}-${rangeLabel}.csv`}
        />
      </div>

      <Panel>
        {tab === "pnl" && <PnlTable data={data} />}
        {tab === "cashflow" && <CashflowTable data={data} />}
        {tab === "aging" && <AgingTable data={data} />}
        {tab === "projects" && <ProjectsTable data={data} />}
        {tab === "partners" && <PartnerStatementTable data={data} />}
        {tab === "reserve" && (
          <ReservePanel balanceMinor={data.reserve.balanceMinor} entries={data.reserve.entries} reservePercent={reservePercent} />
        )}
      </Panel>

      <Panel>
        <div className="flex flex-wrap items-end justify-between gap-3 px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">Accountant export</h2>
            <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
              Every posted transaction of a month with net, KDV, gross, TRY value, rate and official invoice number.
            </p>
          </div>
          <div className="flex items-end gap-2">
            <Dropdown value={accountantMonth} onChange={setAccountantMonth} options={months} searchThreshold={0} className="w-40" />
            <ExportCsvButton
              href={`/finance/reports/export/accountant?month=${accountantMonth}`}
              filename={`kagu-accountant-${accountantMonth}.csv`}
              label="Export month"
            />
          </div>
        </div>
      </Panel>
    </div>
  );
}
