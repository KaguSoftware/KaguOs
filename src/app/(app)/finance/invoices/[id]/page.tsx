import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireFinance } from "@/lib/fin/access";
import { rowsOrThrow, selectOrThrow } from "@/lib/data/query";
import { PageHeader } from "@/components/shell/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { FxBadge, InvoiceStatusChip, Money } from "@/components/finance/shell";
import { formatDateTR, formatBp } from "@/lib/fin/format";
import type { FinInvoice, FinInvoicePayment, FinMilestone, FinTransaction } from "@/lib/fin/types";
import { effectiveStatus, tryAtInvoiceRate } from "@/components/finance/revenue/calc";
import { InvoiceActions } from "@/components/finance/revenue/invoice-actions";
import { todayInIstanbul } from "@/lib/dates";

export const metadata: Metadata = { title: "Invoice" };

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[calc(12px*var(--text-scale,1))] text-faint">{label}</dt>
      <dd className="mt-0.5 truncate text-sm tabular-nums text-ink">{children}</dd>
    </div>
  );
}

const rateText = (r: string | null) =>
  r ? Number(r).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 6 }) : "-";

export default async function InvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireFinance();

  const { data } = await selectOrThrow(
    ctx.supabase.from("fin_invoices").select("*").eq("id", id).maybeSingle(),
    "fin_invoices"
  );
  if (!data) notFound();
  const inv = data as FinInvoice;

  const [payments, milestones, client, project] = await Promise.all([
    rowsOrThrow(
      ctx.supabase
        .from("fin_invoice_payments")
        .select("*")
        .eq("invoice_id", id)
        .eq("status", "active")
        .order("created_at"),
      "fin_invoice_payments"
    ) as Promise<FinInvoicePayment[]>,
    rowsOrThrow(
      ctx.supabase.from("fin_milestones").select("*").eq("invoice_id", id).order("sort_order"),
      "fin_milestones"
    ) as Promise<FinMilestone[]>,
    inv.counterparty_id
      ? selectOrThrow(
          ctx.supabase.from("fin_counterparties").select("id, name").eq("id", inv.counterparty_id).maybeSingle(),
          "fin_counterparties"
        ).then((r) => r.data as { id: string; name: string } | null)
      : Promise.resolve(null),
    inv.fin_project_id
      ? selectOrThrow(
          ctx.supabase.from("fin_projects").select("id, name").eq("id", inv.fin_project_id).maybeSingle(),
          "fin_projects"
        ).then((r) => r.data as { id: string; name: string } | null)
      : Promise.resolve(null),
  ]);

  const txIds = payments.map((p) => p.transaction_id);
  const txs = txIds.length
    ? ((await rowsOrThrow(
        ctx.supabase.from("fin_transactions").select("id, occurred_on, description").in("id", txIds),
        "fin_transactions"
      )) as Pick<FinTransaction, "id" | "occurred_on" | "description">[])
    : [];
  const txById = new Map(txs.map((t) => [t.id, t]));

  const paidMinor = payments.reduce((s, p) => s + p.amount_minor, 0);
  const outstanding = inv.gross_minor - paidMinor;
  const status = effectiveStatus(inv, paidMinor, todayInIstanbul());
  const kurNet = payments.reduce((s, p) => s + (p.kur_farki_try_minor ?? 0), 0);
  const isVoid = status === "void";
  const grossTry = inv.gross_try_minor ?? tryAtInvoiceRate(inv.gross_minor, inv);

  return (
    <>
      <PageHeader
        title={inv.internal_number}
        text
        back="/finance/invoices"
        description={[client?.name, project?.name].filter(Boolean).join(" · ") || "No client or project"}
        action={<InvoiceStatusChip status={status} />}
      />
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Panel>
            <PanelHeader title="Amounts" />
            <dl className="grid grid-cols-2 gap-x-4 gap-y-4 p-4 sm:grid-cols-4">
              <Fact label="Net">
                <Money minor={inv.net_minor} currency={inv.currency} />
              </Fact>
              <Fact label={`KDV ${formatBp(inv.kdv_bp)}`}>
                <Money minor={inv.kdv_minor} currency={inv.currency} />
              </Fact>
              <Fact label="Gross">
                <Money minor={inv.gross_minor} currency={inv.currency} className="font-semibold" />
              </Fact>
              <Fact label="Outstanding">
                {isVoid ? <span className="text-faint">-</span> : <Money minor={outstanding} currency={inv.currency} />}
              </Fact>
              <Fact label="Issued">{formatDateTR(inv.issue_date)}</Fact>
              <Fact label="Due">{inv.due_date ? formatDateTR(inv.due_date) : "-"}</Fact>
              {inv.currency !== "TRY" && (
                <Fact label="Gross in TRY">
                  <Money minor={grossTry} currency="TRY" />
                </Fact>
              )}
              <Fact label="Kur farkı">
                {kurNet ? <Money minor={kurNet} currency="TRY" signed tone="auto" /> : <span className="text-faint">-</span>}
              </Fact>
            </dl>
            {inv.currency !== "TRY" && (
              <div className="border-t border-line px-4 py-3">
                <FxBadge
                  rate={inv.fx_rate}
                  rateDate={inv.fx_rate_date}
                  source={inv.fx_source}
                  currency={inv.currency}
                />
              </div>
            )}
          </Panel>

          <Panel>
            <PanelHeader
              title="Payments"
              summary={payments.length ? `${payments.length} allocation${payments.length === 1 ? "" : "s"}` : undefined}
            />
            {payments.length === 0 ? (
              <p className="px-4 py-6 text-sm text-faint">No payments allocated yet.</p>
            ) : (
              <ul>
                {payments.map((p) => {
                  const tx = txById.get(p.transaction_id);
                  return (
                    <li
                      key={p.id}
                      className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 border-b border-line px-4 py-3 last:border-b-0"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">
                          <Link
                            href={`/finance/transactions/${p.transaction_id}`}
                            className="underline-offset-2 hover:underline"
                          >
                            {tx?.description || "Receipt"}
                          </Link>
                        </p>
                        <p className="text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
                          {tx ? formatDateTR(tx.occurred_on) : ""}
                          {inv.currency !== "TRY" &&
                            ` · rate ${rateText(p.invoice_fx_rate)} → ${rateText(p.payment_fx_rate)}`}
                        </p>
                      </div>
                      <div className="text-right text-sm">
                        <Money minor={p.amount_minor} currency={inv.currency} />
                        {p.kur_farki_try_minor ? (
                          <p className="text-[calc(12px*var(--text-scale,1))]">
                            <span className="text-faint">kur farkı </span>
                            <Money minor={p.kur_farki_try_minor} currency="TRY" signed tone="auto" />
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>

          {milestones.length > 0 && (
            <Panel>
              <PanelHeader title="Milestones billed" />
              <ul>
                {milestones.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm last:border-b-0"
                  >
                    <span className="min-w-0 truncate text-ink">{m.name}</span>
                    {m.amount_minor != null && m.currency && <Money minor={m.amount_minor} currency={m.currency} className="text-muted" />}
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {inv.notes && (
            <Panel>
              <PanelHeader title="Notes" />
              <p className="whitespace-pre-wrap px-4 py-3 text-sm text-muted">{inv.notes}</p>
            </Panel>
          )}
        </div>

        <aside className="min-w-0">
          <Panel className="p-4">
            {isVoid ? (
              <p className="text-sm text-muted">This invoice is void and can no longer be changed.</p>
            ) : (
              <InvoiceActions
                invoiceId={inv.id}
                officialNumber={inv.official_number}
                canSend={inv.status === "draft"}
                canPay={status !== "draft" && status !== "paid"}
                canVoid={payments.length === 0}
              />
            )}
          </Panel>
        </aside>
      </div>
    </>
  );
}
