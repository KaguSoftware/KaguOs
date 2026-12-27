import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { FileText } from "lucide-react";
import { Money } from "@/components/finance/shell";
import { AGING_BUCKETS } from "@/lib/fin/aging";
import { formatBp, formatDateTR } from "@/lib/fin/format";
import { monthRange } from "@/lib/fin/readutil";
import type { ReportSummary } from "@/components/finance/reports/data";
import { monthName } from "@/components/finance/planning/months";

const TH = "px-3 py-2 text-right font-medium whitespace-nowrap";
const TD = "px-3 py-2 text-right";
const FIRST_TH = "sticky left-0 z-[1] bg-surface px-4 py-2 text-left font-medium";
const FIRST_TD = "sticky left-0 z-[1] bg-surface px-4 py-2 text-left text-ink";

function Table({ caption, children, min = "36rem" }: { caption: string; children: React.ReactNode; min?: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" style={{ minWidth: min }}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

const short = (m: string) => monthName(m).slice(0, 3) + " " + m.slice(2, 4);

export function PnlTable({ data }: { data: ReportSummary }) {
  const months = monthRange(data.from, data.to);
  const income = data.pnl.rows.filter((r) => r.kind === "income");
  const expense = data.pnl.rows.filter((r) => r.kind === "expense");
  if (data.pnl.rows.length === 0) return <Empty text="No posted income or expenses in this range." />;
  const section = (title: string, rows: typeof income) => (
    <>
      <tr><th colSpan={months.length + 2} scope="colgroup" className="bg-raised/40 px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wide text-faint">{title}</th></tr>
      {rows.map((r) => (
        <tr key={r.categoryId} className="border-b border-line/60">
          <th scope="row" className={FIRST_TD + " font-normal"}>{r.name}</th>
          {months.map((m) => <td key={m} className={TD}><Money minor={r.byMonth[m] ?? 0} currency="TRY" /></td>)}
          <td className={TD + " font-medium"}><Money minor={r.total} currency="TRY" /></td>
        </tr>
      ))}
    </>
  );
  const t = data.pnl.totals;
  return (
    <Table caption="Monthly profit and loss by category, in TRY, without KDV" min={`${14 + months.length * 7}rem`}>
      <thead>
        <tr className="border-b border-line text-xs text-faint">
          <th scope="col" className={FIRST_TH}>Category</th>
          {months.map((m) => <th key={m} scope="col" className={TH}>{short(m)}</th>)}
          <th scope="col" className={TH}>Total</th>
        </tr>
      </thead>
      <tbody>
        {section("Income", income)}
        {section("Expenses", expense)}
        <tr className="border-t border-line-strong font-semibold">
          <th scope="row" className={FIRST_TD}>Profit</th>
          {months.map((m) => <td key={m} className={TD}><Money minor={t.byMonth[m]?.profit ?? 0} currency="TRY" tone="auto" /></td>)}
          <td className={TD}><Money minor={t.profit} currency="TRY" tone="auto" /></td>
        </tr>
      </tbody>
    </Table>
  );
}

export function CashflowTable({ data }: { data: ReportSummary }) {
  const months = data.cashflow.months;
  if (months.length === 0) return <Empty text="Nothing in this range." />;
  const names = (pick: "inByCategory" | "outByCategory") =>
    [...new Set(months.flatMap((m) => Object.keys(m[pick])))].sort();
  const block = (title: string, pick: "inByCategory" | "outByCategory", tone: "income" | "expense") => {
    const cats = names(pick);
    return (
      <>
        <tr><th colSpan={months.length + 2} scope="colgroup" className="bg-raised/40 px-4 py-1.5 text-left text-xs font-medium uppercase tracking-wide text-faint">{title}</th></tr>
        {cats.map((c) => (
          <tr key={c} className="border-b border-line/60">
            <th scope="row" className={FIRST_TD + " font-normal"}>{c}</th>
            {months.map((m) => <td key={m.month} className={TD}>{m[pick][c] ? <Money minor={m[pick][c]} currency="TRY" /> : <span className="text-faint">·</span>}</td>)}
            <td className={TD + " font-medium"}><Money minor={months.reduce((s, m) => s + (m[pick][c] ?? 0), 0)} currency="TRY" tone={tone} /></td>
          </tr>
        ))}
        {cats.length === 0 && <tr><td colSpan={months.length + 2} className="px-4 py-2 text-faint">None</td></tr>}
      </>
    );
  };
  return (
    <Table caption="Cash-flow statement: money in and out by category, per month, in TRY" min={`${14 + months.length * 7}rem`}>
      <thead>
        <tr className="border-b border-line text-xs text-faint">
          <th scope="col" className={FIRST_TH}>Category</th>
          {months.map((m) => <th key={m.month} scope="col" className={TH}>{short(m.month)}</th>)}
          <th scope="col" className={TH}>Total</th>
        </tr>
      </thead>
      <tbody>
        {block("Money in", "inByCategory", "income")}
        {block("Money out", "outByCategory", "expense")}
        <tr className="border-t border-line-strong font-semibold">
          <th scope="row" className={FIRST_TD}>Net cash flow</th>
          {months.map((m) => <td key={m.month} className={TD}><Money minor={m.net} currency="TRY" tone="auto" /></td>)}
          <td className={TD}><Money minor={months.reduce((s, m) => s + m.net, 0)} currency="TRY" tone="auto" /></td>
        </tr>
      </tbody>
    </Table>
  );
}

const BUCKET: Record<string, string> = { current: "Current", d1_30: "1–30", d31_60: "31–60", d61_90: "61–90", d90_plus: "90+" };

export function AgingTable({ data }: { data: ReportSummary }) {
  const a = data.aging;
  if (a.byClient.length === 0) return <Empty text="No open receivables." />;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2 px-4 pb-3 pt-4 sm:grid-cols-5">
        {AGING_BUCKETS.map((b) => (
          <div key={b} className="rounded-md border border-line px-3 py-2">
            <p className="text-xs text-faint">{BUCKET[b]}{b === "current" ? "" : " days late"}</p>
            <p className="text-sm font-semibold"><Money minor={a.buckets[b]} currency="TRY" tone={b === "current" || a.buckets[b] === 0 ? "plain" : "expense"} /></p>
          </div>
        ))}
      </div>
      <Table caption="Receivables aging by client, in TRY" min="40rem">
        <thead>
          <tr className="border-b border-line text-xs text-faint">
            <th scope="col" className={FIRST_TH}>Client</th>
            {AGING_BUCKETS.map((b) => <th key={b} scope="col" className={TH}>{BUCKET[b]}</th>)}
            <th scope="col" className={TH}>Total</th>
          </tr>
        </thead>
        <tbody>
          {a.byClient.map((c) => (
            <tr key={c.counterpartyId ?? "none"} className="border-b border-line/60">
              <th scope="row" className={FIRST_TD + " font-normal"}>{c.name ?? "No client"}</th>
              {AGING_BUCKETS.map((b) => <td key={b} className={TD}>{c.buckets[b] ? <Money minor={c.buckets[b]} currency="TRY" /> : <span className="text-faint">·</span>}</td>)}
              <td className={TD + " font-medium"}><Money minor={c.totalTryMinor} currency="TRY" /></td>
            </tr>
          ))}
          <tr className="border-t border-line-strong font-semibold">
            <th scope="row" className={FIRST_TD}>Total</th>
            {AGING_BUCKETS.map((b) => <td key={b} className={TD}><Money minor={a.buckets[b]} currency="TRY" /></td>)}
            <td className={TD}><Money minor={a.totalTryMinor} currency="TRY" /></td>
          </tr>
        </tbody>
      </Table>
      <p className="px-4 py-3 text-xs text-faint">As of today, regardless of the month range. Buckets are days past due.</p>
    </div>
  );
}

export function ProjectsTable({ data }: { data: ReportSummary }) {
  if (data.projects.length === 0) return <Empty text="No projects yet." />;
  return (
    <Table caption="Project profitability" min="56rem">
      <thead>
        <tr className="border-b border-line text-xs text-faint">
          <th scope="col" className={FIRST_TH}>Project</th>
          <th scope="col" className={TH}>Contract</th>
          <th scope="col" className={TH}>Invoiced</th>
          <th scope="col" className={TH}>Paid</th>
          <th scope="col" className={TH}>Outstanding</th>
          <th scope="col" className={TH}>Revenue (TRY)</th>
          <th scope="col" className={TH}>Direct cost</th>
          <th scope="col" className={TH}>Margin</th>
          <th scope="col" className={TH}>Per hour</th>
        </tr>
      </thead>
      <tbody>
        {data.projects.map((p) => (
          <tr key={p.projectId} className="border-b border-line/60 last:border-0">
            <th scope="row" className={FIRST_TD + " font-normal"}>
              {p.name}
              {p.client && <span className="block text-xs text-faint">{p.client}</span>}
            </th>
            <td className={TD}><Money minor={p.contractMinor} currency={p.currency} /></td>
            <td className={TD}><Money minor={p.invoicedMinor} currency={p.currency} /></td>
            <td className={TD}><Money minor={p.paidMinor} currency={p.currency} /></td>
            <td className={TD}><Money minor={p.outstandingMinor} currency={p.currency} /></td>
            <td className={TD}><Money minor={p.revenueTryMinor} currency="TRY" /></td>
            <td className={TD}><Money minor={p.directCostTryMinor} currency="TRY" /></td>
            <td className={TD}>
              <Money minor={p.marginTryMinor} currency="TRY" tone="auto" />
              {p.marginBp != null && <span className="block text-xs text-faint tabular-nums">{formatBp(p.marginBp)}</span>}
            </td>
            <td className={TD}><Money minor={p.effectiveHourlyTryMinor} currency="TRY" /></td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

const KIND: Record<string, string> = { capital_in: "Capital in", draw: "Draw", profit_allocation: "Profit allocation", adjustment: "Adjustment" };

export function PartnerStatementTable({ data }: { data: ReportSummary }) {
  const { rows, opening } = data.statement;
  return (
    <div>
      <p className="px-4 pt-3 text-xs text-faint">Internal partner agreement, in TRY. Balances carry across the range.</p>
      <dl className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-2">
        {opening.map((o) => (
          <div key={o.partnerName} className="flex items-baseline justify-between rounded-md border border-line px-3 py-2 text-sm">
            <dt className="text-muted">{o.partnerName}, balance before {monthName(data.from)}</dt>
            <dd><Money minor={o.balanceMinor} currency="TRY" /></dd>
          </div>
        ))}
      </dl>
      {rows.length === 0 ? (
        <Empty text="No partner entries in this range." />
      ) : (
        <Table caption="Partner statement" min="40rem">
          <thead>
            <tr className="border-b border-line text-xs text-faint">
              <th scope="col" className="px-4 py-2 text-left font-medium">Date</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">Partner</th>
              <th scope="col" className="px-3 py-2 text-left font-medium">Entry</th>
              <th scope="col" className={TH}>Amount</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.entry.id} className="border-b border-line/60 last:border-0">
                <td className="whitespace-nowrap px-4 py-2 tabular-nums text-muted">{formatDateTR(r.entry.entry_date)}</td>
                <td className="px-3 py-2 text-ink">{r.partnerName}</td>
                <td className="px-3 py-2 text-ink">{KIND[r.entry.kind]}{r.entry.reverses_id && <Badge tone="faint" className="ml-1.5">Reversal</Badge>}</td>
                <td className={TD}><Money minor={r.entry.amount_minor} currency="TRY" signed tone="auto" /></td>
                <td className="px-4 py-2 text-right"><Money minor={r.balanceMinor} currency="TRY" /></td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <EmptyState icon={FileText} title={text} />;
}
