import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { getMembersMap } from "@/lib/data/members";
import { todayInIstanbul } from "@/lib/utils";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Money, FxBadge, TransactionStatusChip } from "@/components/finance/shell";
import { loadRefData } from "@/components/finance/shell/ref-data";
import { Attachment, DetailsEditor, StatusActions } from "@/components/finance/transactions/detail-actions";
import { formatBp, formatDateTR } from "@/lib/fin/format";
import type { FinAuditEntry, FinTransaction } from "@/lib/fin/types";
import { ReviewFlagBanner } from "@/components/finance/shell/review-flags";
import type { ReviewFlagView } from "@/components/finance/shell/review-flag-titles";

export const metadata: Metadata = { title: "Transaction" };

const UUID = /^[0-9a-f-]{36}$/i;
const T13 = "text-[calc(13px*var(--text-scale,1))]";

const FIELD_LABEL: Record<string, string> = {
  status: "Status",
  description: "Description",
  category_id: "Category",
  counterparty_id: "Counterparty",
  fin_project_id: "Project",
  attachment_path: "Attachment",
  amount_minor: "Amount",
  occurred_on: "Date",
};

/** One readable line per audit row: what changed, never the whole JSON. */
function auditSummary(e: FinAuditEntry): string {
  if (e.action === "insert") return "Created";
  if (e.action === "delete") return "Deleted";
  const changed = Object.keys(e.new ?? {})
    .filter((k) => !["updated_at", "updated_by", "source", "created_at"].includes(k))
    .filter((k) => JSON.stringify(e.old?.[k]) !== JSON.stringify(e.new?.[k]));
  if (changed.length === 0) return "Updated";
  return `Changed ${changed.map((k) => FIELD_LABEL[k] ?? k).join(", ")}`;
}

const SOURCE_LABEL: Record<string, string> = {
  ui: "web app",
  mcp: "Claude (MCP)",
  import: "CSV import",
  recurring: "recurring rule",
  migration: "migration",
  system: "system",
};

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const ctx = await requireFinance();
  const db = ctx.supabase;

  const [txRes, ref, audit, members, related, flags] = await Promise.all([
    selectOrThrow(db.from("fin_transactions").select("*").eq("id", id).maybeSingle(), "fin_transactions"),
    loadRefData(ctx),
    rowsOrThrow(
      db
        .from("fin_audit_log")
        .select("*")
        .eq("table_name", "fin_transactions")
        .eq("row_id", id)
        .order("at", { ascending: true }),
      "fin_audit_log"
    ),
    getMembersMap(db),
    // The reversal of this row, or the row this one reverses.
    rowsOrThrow(
      db.from("fin_transactions").select("id, reverses_id, occurred_on").or(`reverses_id.eq.${id},id.eq.${id}`),
      "fin_transactions (reversal)"
    ),
    rowsOrThrow(
      db
        .from("fin_review_flags")
        .select("id, kind, note, resolved_at, resolution_note")
        .eq("record_table", "fin_transactions")
        .eq("record_id", id)
        .order("created_at"),
      "fin_review_flags"
    ) as Promise<ReviewFlagView[]>,
  ]);
  const tx = txRes.data as FinTransaction | null;
  if (!tx) notFound();

  const reversal = related.find((r) => r.reverses_id === tx.id);
  const name = (id: string | null) => ref.accounts.find((a) => a.id === id)?.name ?? "—";
  const category = ref.categories.find((c) => c.id === tx.category_id)?.name ?? "—";
  const counterparty = ref.counterparties.find((c) => c.id === tx.counterparty_id)?.name ?? "—";
  const project = ref.projects.find((p) => p.id === tx.fin_project_id)?.name ?? "—";
  const signed = tx.direction === "out" ? -tx.amount_minor : tx.amount_minor;

  const rows: [string, React.ReactNode][] = [
    ["Date", <span key="d" className="tabular-nums">{formatDateTR(tx.occurred_on)}</span>],
    ["Direction", tx.direction === "in" ? "Money in" : tx.direction === "out" ? "Money out" : "Transfer"],
    [tx.direction === "transfer" ? "From account" : "Account", name(tx.account_id)],
    ...(tx.direction === "transfer" ? ([["To account", name(tx.counter_account_id)]] as [string, React.ReactNode][]) : []),
    ["Category", category],
    ["Counterparty", counterparty],
    ["Project", project],
  ];
  if (tx.kdv_bp !== null) {
    rows.push([
      "KDV",
      <span key="k" className="tabular-nums">
        {formatBp(tx.kdv_bp)} · net <Money minor={tx.net_minor} currency={tx.currency} /> + KDV{" "}
        <Money minor={tx.kdv_minor} currency={tx.currency} />
      </span>,
    ]);
  }

  return (
    <>
      <PageHeader
        title={tx.description || "Transaction"}
        text
        back="/finance/transactions"
        description={formatDateTR(tx.occurred_on)}
        actions={undefined}
      />
      <div className="grid max-w-3xl gap-6">
        {flags.map((f) => (
          <ReviewFlagBanner key={f.id} flag={f} />
        ))}
        <Panel>
          <div className="flex flex-wrap items-start justify-between gap-4 p-4">
            <div>
              <p className="text-3xl font-semibold tabular-nums">
                <Money minor={signed} currency={tx.currency} tone={tx.direction === "transfer" ? "plain" : "auto"} />
              </p>
              {tx.currency !== "TRY" && (
                <div className="mt-1 space-y-1">
                  <p className={`text-muted ${T13}`}>
                    ≈ <Money minor={tx.amount_try_minor} currency="TRY" />
                  </p>
                  <FxBadge rate={tx.fx_rate} rateDate={tx.fx_rate_date} source={tx.fx_source} currency={tx.currency} />
                  {tx.fx_override_reason && (
                    <p className={`text-faint ${T13}`}>Manual rate reason: {tx.fx_override_reason}</p>
                  )}
                </div>
              )}
            </div>
            <TransactionStatusChip status={tx.status} />
          </div>
          <dl className="grid gap-x-6 gap-y-2 border-t border-line p-4 sm:grid-cols-2">
            {rows.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className={`text-faint ${T13}`}>{k}</dt>
                <dd className="truncate text-sm text-ink">{v}</dd>
              </div>
            ))}
          </dl>
          {(tx.reverses_id || reversal) && (
            <p className={`border-t border-line px-4 py-3 text-muted ${T13}`}>
              {tx.reverses_id ? (
                <>
                  This entry reverses{" "}
                  <Link className="text-ink underline" href={`/finance/transactions/${tx.reverses_id}`}>
                    another transaction
                  </Link>
                  .
                </>
              ) : (
                <>
                  Reversed on{" "}
                  <Link className="text-ink underline" href={`/finance/transactions/${reversal!.id}`}>
                    {formatDateTR(reversal!.occurred_on)}
                  </Link>
                  .
                </>
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t border-line p-4">
            <StatusActions
              id={tx.id}
              status={tx.status}
              alreadyReversed={Boolean(reversal)}
              isReversal={Boolean(tx.reverses_id)}
              today={todayInIstanbul()}
            />
          </div>
        </Panel>

        {tx.status !== "void" && (
          <DetailsEditor
            id={tx.id}
            direction={tx.direction}
            description={tx.description ?? ""}
            categoryId={tx.category_id ?? ""}
            counterpartyId={tx.counterparty_id ?? ""}
            projectId={tx.fin_project_id ?? ""}
            categories={ref.categories}
            counterparties={ref.counterparties}
            projects={ref.projects}
          />
        )}

        <Attachment id={tx.id} path={tx.attachment_path} />

        <Panel>
          <PanelHeader title="History" summary="Every change, who made it and how" />
          <ol className="divide-y divide-line">
            {(audit as FinAuditEntry[]).map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
                <span className="text-sm text-ink">{auditSummary(e)}</span>
                <span className={`text-faint ${T13}`}>
                  {(e.actor && members[e.actor]?.name) || "System"} via {SOURCE_LABEL[e.source ?? ""] ?? e.source ?? "unknown"} ·{" "}
                  <span className="tabular-nums">
                    {new Intl.DateTimeFormat("en-GB", {
                      dateStyle: "short",
                      timeStyle: "short",
                      timeZone: "Europe/Istanbul",
                    }).format(new Date(e.at))}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
    </>
  );
}
