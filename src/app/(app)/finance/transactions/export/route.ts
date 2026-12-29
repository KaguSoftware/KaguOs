import { getSessionContext } from "@/lib/data/session";
import { allRowsOrThrow } from "@/lib/data/query";
import { isFinanceMember } from "@/lib/fin/access";
import { loadRefData } from "@/lib/fin/read/ref-data";
import { filteredTransactions, parseTransactionFilters } from "@/lib/fin/read/transaction-filters";
import { decimalString, toCsv } from "@/lib/fin/reports";
import type { FinTransaction } from "@/lib/fin/types";
import { todayInIstanbul } from "@/lib/utils";

/**
 * GET /finance/transactions/export — every row the ledger's filters match, as
 * CSV (the page itself shows 50 at a time). Non-members get a bare 404.
 */
export async function GET(request: Request) {
  const ctx = await getSessionContext();
  if (!(await isFinanceMember(ctx))) return new Response("Not found", { status: 404 });

  const params = new URL(request.url).searchParams;
  const filters = parseTransactionFilters((key) => params.get(key) ?? "");
  const [ref, rows] = await Promise.all([
    loadRefData(ctx),
    allRowsOrThrow(
      (a, b) =>
        filteredTransactions(ctx.supabase, filters)
          .order("occurred_on", { ascending: false })
          .order("id", { ascending: false })
          .range(a, b),
      "fin_transactions (export)"
    ) as Promise<FinTransaction[]>,
  ]);

  const names = (list: { id: string; name: string }[]) => new Map(list.map((x) => [x.id, x.name]));
  const accounts = names(ref.accounts);
  const categories = names(ref.categories);
  const counterparties = names(ref.counterparties);
  const projects = names(ref.projects);
  const name = (map: Map<string, string>, id: string | null) => (id ? (map.get(id) ?? "") : "");

  const csv = toCsv(
    rows.map((t) => ({
      date: t.occurred_on,
      direction: t.direction,
      amount: decimalString(t.amount_minor),
      currency: t.currency,
      amount_try: t.amount_try_minor == null ? "" : decimalString(t.amount_try_minor),
      status: t.status,
      description: t.description ?? "",
      account: name(accounts, t.account_id),
      to_account: name(accounts, t.counter_account_id),
      category: name(categories, t.category_id),
      client_or_vendor: name(counterparties, t.counterparty_id),
      project: name(projects, t.fin_project_id),
    }))
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="kagu-transactions-${todayInIstanbul()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
