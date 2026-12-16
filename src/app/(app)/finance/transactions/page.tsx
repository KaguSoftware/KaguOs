import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Receipt, Upload } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { selectOrThrow } from "@/lib/data/query";
import { NavAction, PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { LinkButton } from "@/components/ui/link-button";
import { Panel } from "@/components/ui/panel";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { TransactionFilters } from "@/components/finance/transactions/filters";
import { TransactionRow, type TxLookup } from "@/components/finance/transactions/row";
import type { FinTransaction } from "@/lib/fin/types";

export const metadata: Metadata = { title: "Transactions" };

const PAGE = 50;
const UUID = /^[0-9a-f-]{36}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function TransactionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const ctx = await requireFinance();
  const sp = await searchParams;
  const page = Math.max(1, Number(one(sp.page)) || 1);

  const from = DATE.test(one(sp.from)) ? one(sp.from) : "";
  const to = DATE.test(one(sp.to)) ? one(sp.to) : "";
  const account = UUID.test(one(sp.account)) ? one(sp.account) : "";
  const category = UUID.test(one(sp.category)) ? one(sp.category) : "";
  const counterparty = UUID.test(one(sp.counterparty)) ? one(sp.counterparty) : "";
  const project = UUID.test(one(sp.project)) ? one(sp.project) : "";
  const currency = /^[A-Z]{3}$/.test(one(sp.currency)) ? one(sp.currency) : "";
  const status = ["posted", "pending", "void"].includes(one(sp.status)) ? one(sp.status) : "";

  let query = ctx.supabase.from("fin_transactions").select("*", { count: "exact" });
  if (from) query = query.gte("occurred_on", from);
  if (to) query = query.lte("occurred_on", to);
  if (account) query = query.or(`account_id.eq.${account},counter_account_id.eq.${account}`);
  if (category) query = query.eq("category_id", category);
  if (counterparty) query = query.eq("counterparty_id", counterparty);
  if (project) query = query.eq("fin_project_id", project);
  if (currency) query = query.eq("currency", currency);
  query = status ? query.eq("status", status) : query.neq("status", "void");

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

  const filtered = Boolean(from || to || account || category || counterparty || project || currency || status);

  return (
    <>
      <PageHeader
        title="Transactions"
        description={`${total.toLocaleString("en-GB")} ${total === 1 ? "entry" : "entries"} in the ledger.`}
        actions={
          <>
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
