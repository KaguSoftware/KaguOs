import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Receipt, Upload } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { selectOrThrow } from "@/lib/data/query";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { Panel } from "@/components/ui/panel";
import { filteredTransactions, parseTransactionFilters } from "@/lib/fin/read/transaction-filters";
import { ExportCsvButton } from "@/components/finance/reports/export-button";
import { loadRefData } from "@/lib/fin/read/ref-data";
import { TransactionFilters } from "@/components/finance/transactions/filters";
import { TransactionRow, type TxLookup } from "@/components/finance/transactions/row";
import type { FinTransaction } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Transactions" };

const PAGE = 50;

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const ctx = await requireFinance();
  const sp = await searchParams;
  const page = Math.max(1, Number(one(sp.page)) || 1);

  const filters = parseTransactionFilters((key) => one(sp[key]));
  const query = filteredTransactions(ctx.supabase, filters);

  const [ref, result] = await Promise.all([
    loadRefData(ctx),
    selectOrThrow(
      query
        .order("occurred_on", { ascending: false })
        .order("id", { ascending: false })
        .range((page - 1) * PAGE, page * PAGE - 1),
      "fin_transactions"
    ),
  ]);
  const rows = (result.data ?? []) as FinTransaction[];
  const total = result.count ?? rows.length;
  const pages = Math.max(1, Math.ceil(total / PAGE));

  const lookup: TxLookup = {
    accounts: new Map(ref.accounts.map((a) => [a.id, a.name])),
    categories: new Map(ref.categories.map((c) => [c.id, c.name])),
    counterparties: new Map(ref.counterparties.map((c) => [c.id, c.name])),
  };

  const hrefFor = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      const val = one(v);
      if (val && k !== "page") q.set(k, val);
    }
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `/finance/transactions?${s}` : "/finance/transactions";
  };

  const filtered = Object.values(filters).some(Boolean);
  const exportQuery = new URLSearchParams(Object.entries(filters).filter(([, v]) => v)).toString();

  return (
    <>
      <PageHeader
        title="Transactions"
        description={`${total.toLocaleString("en-GB")} ${total === 1 ? "entry" : "entries"} in the ledger.`}
        actions={
          <>
            <ExportCsvButton
              href={`/finance/transactions/export${exportQuery ? `?${exportQuery}` : ""}`}
              filename="kagu-transactions.csv"
              disabled={total === 0}
            />
            <NavAction href="/finance/transactions/import" label="Import CSV" icon={<Upload />} variant="outline" />
            <NavAction href="/finance/transactions/new" label="New transaction" icon={<Plus />} />
          </>
        }
      />
      <TransactionFilters
        accounts={ref.accounts}
        categories={ref.categories}
        counterparties={ref.counterparties}
        projects={ref.projects}
        currencies={ref.currencies}
      />
      <Panel>
        {rows.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={filtered ? "Nothing matches these filters" : "No transactions yet"}
            hint={
              filtered
                ? "Widen the dates or clear a filter."
                : "Record one, or import a bank statement CSV."
            }
            action={!filtered && <LinkButton href="/finance/transactions/new">New transaction</LinkButton>}
          />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} lookup={lookup} />
            ))}
          </ul>
        )}
      </Panel>
      {pages > 1 && (
        <nav aria-label="Pages" className="mt-4 flex items-center justify-between text-sm text-muted">
          {page > 1 ? (
            <Link href={hrefFor(page - 1)} className="hover:text-ink">← Newer</Link>
          ) : (
            <span />
          )}
          <span className="tabular-nums text-faint">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Link href={hrefFor(page + 1)} className="hover:text-ink">Older →</Link>
          ) : (
            <span />
          )}
        </nav>
      )}
    </>
  );
}
