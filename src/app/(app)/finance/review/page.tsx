import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Flag } from "lucide-react";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { Money } from "@/components/finance/shell";
import { FLAG_TITLE, type ReviewFlagView } from "@/components/finance/shell/review-flag-titles";
import { formatDateTR } from "@/lib/fin/format";

export const metadata: Metadata = { title: "To review" };

type Flag = ReviewFlagView & { record_table: string; record_id: string };
type Tx = { id: string; occurred_on: string; description: string | null; amount_minor: number; currency: string; direction: string };
type Rule = { id: string; description: string; amount_minor: number; currency: string; interval: string };

/**
 * Records flagged for a human look (migration findings, later MCP/Claude ones).
 * Flags point at records; they never change them. Open one to see the record,
 * correct it there (or through the MCP connector, audited), then mark it reviewed.
 */
export default async function ReviewPage() {
  const ctx = await requireFinance();
  const db = ctx.supabase;
  const flags = (await rowsOrThrow(
    db
      .from("fin_review_flags")
      .select("id, kind, note, resolved_at, resolution_note, record_table, record_id")
      .order("resolved_at", { ascending: true, nullsFirst: true })
      .order("created_at"),
    "fin_review_flags"
  )) as Flag[];

  const txIds = flags.filter((f) => f.record_table === "fin_transactions").map((f) => f.record_id);
  const ruleIds = flags.filter((f) => f.record_table === "fin_recurring_rules").map((f) => f.record_id);
  const [txs, rules] = await Promise.all([
    txIds.length
      ? (rowsOrThrow(
          db.from("fin_transactions").select("id, occurred_on, description, amount_minor, currency, direction").in("id", txIds),
          "fin_transactions"
        ) as Promise<Tx[]>)
      : Promise.resolve([] as Tx[]),
    ruleIds.length
      ? (rowsOrThrow(
          db.from("fin_recurring_rules").select("id, description, amount_minor, currency, interval").in("id", ruleIds),
          "fin_recurring_rules"
        ) as Promise<Rule[]>)
      : Promise.resolve([] as Rule[]),
  ]);
  const txById = new Map(txs.map((t) => [t.id, t]));
  const ruleById = new Map(rules.map((r) => [r.id, r]));

  const open = flags.filter((f) => !f.resolved_at);
  const done = flags.filter((f) => f.resolved_at);

  const row = (f: Flag) => {
    const tx = f.record_table === "fin_transactions" ? txById.get(f.record_id) : undefined;
    const rule = f.record_table === "fin_recurring_rules" ? ruleById.get(f.record_id) : undefined;
    const href = tx ? `/finance/transactions/${f.record_id}` : rule ? `/finance/expenses/recurring/${f.record_id}` : null;
    const title = tx ? tx.description || "Transaction" : rule ? rule.description : "Record";
    const meta = tx ? formatDateTR(tx.occurred_on) : rule ? `Recurring · ${rule.interval}` : f.record_table;
    const body = (
      <>
        <Flag className={`mt-0.5 size-4 shrink-0 ${f.resolved_at ? "text-faint" : "text-amber"}`} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className={`block text-[calc(12px*var(--text-scale,1))] font-medium ${f.resolved_at ? "text-faint" : "text-amber"}`}>
            {FLAG_TITLE[f.kind]}
          </span>
          <span className="block truncate text-sm font-medium text-ink">{title}</span>
          <span className="block truncate text-[calc(12px*var(--text-scale,1))] text-faint">
            {meta} · {f.resolved_at ? `Reviewed: ${f.resolution_note}` : f.note}
          </span>
        </span>
        {(tx || rule) && (
          <span className="shrink-0 text-right text-sm font-medium">
            <Money
              minor={tx ? (tx.direction === "out" ? -tx.amount_minor : tx.amount_minor) : -(rule?.amount_minor ?? 0)}
              currency={(tx ?? rule)!.currency}
              tone="auto"
            />
          </span>
        )}
        {href && <ChevronRight className="size-4 shrink-0 text-faint max-md:hidden" aria-hidden />}
      </>
    );
    return (
      <li key={f.id}>
        {href ? (
          <Link href={href} className="chrome pressable-row flex min-h-14 items-start gap-3 px-4 py-3 transition-colors duration-150 hover:bg-raised">
            {body}
          </Link>
        ) : (
          <div className="flex items-start gap-3 px-4 py-3">{body}</div>
        )}
      </li>
    );
  };

  return (
    <>
      <PageHeader
        title="To review"
        back="/finance"
        description="Records flagged for a second look. Flags never change a record: fix it on its own page or through Claude, then mark it reviewed."
      />
      <div className="space-y-6">
        {flags.length === 0 ? (
          <div className="rounded-lg border border-line bg-surface">
            <EmptyState icon={Flag} title="Nothing to review" hint="Flagged records show up here." />
          </div>
        ) : (
          <>
            <Panel>
              <PanelHeader title="Open" summary={open.length ? `${open.length} to look at` : "All reviewed"} />
              {open.length > 0 && <ul className="divide-y divide-line">{open.map(row)}</ul>}
            </Panel>
            {done.length > 0 && (
              <Panel>
                <PanelHeader title="Reviewed" />
                <ul className="divide-y divide-line">{done.map(row)}</ul>
              </Panel>
            )}
          </>
        )}
      </div>
    </>
  );
}
