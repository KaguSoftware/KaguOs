"use client";

import { useRef, useState } from "react";
import { Info } from "lucide-react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Button, ConfirmButton } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dropdown } from "@/components/ui/dropdown";
import { Field } from "@/components/ui/field";
import { NumberInput } from "@/components/ui/number-input";
import { ConfirmSheet } from "@/components/ui/sheet";
import { EmptyState } from "@/components/ui/empty-state";
import { useAction } from "@/lib/use-action";
import { Money } from "@/components/finance/shell";
import { formatBp, formatDateTR } from "@/lib/fin/format";
import { partnerBalance } from "@/lib/fin/partners";
import {
  allocateProfitAction,
  previewAllocationAction,
  reversePartnerEntryAction,
  savePartnerSharesAction,
  type AllocationPreview,
} from "@/lib/fin/actions/partners";
import type { FinPartner, FinPartnerLedgerEntry, PartnerEntryKind } from "@/lib/fin/types";
import { monthName, previousMonth, recentMonths } from "@/components/finance/planning/months";

const KIND_LABEL: Record<PartnerEntryKind, string> = {
  capital_in: "Capital in",
  draw: "Draw",
  profit_allocation: "Profit allocation",
  adjustment: "Adjustment",
  project_payout: "Project payout",
};

export function PartnersView({
  partners,
  ledger,
  today,
}: {
  partners: FinPartner[];
  ledger: FinPartnerLedgerEntry[];
  today: string;
}) {
  return (
    <div className="space-y-6">
      <div
        role="note"
        className="flex gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-[calc(13px*var(--text-scale,1))] text-muted"
      >
        <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />
        <p>
          <span className="font-medium text-ink">Internal partner agreement.</span> The şahıs şirketi
          has one legal owner. These balances record what the partners agreed between themselves.
          They are not company equity and not part of the official books. Amounts are in TRY.
        </p>
      </div>

      {partners.length === 0 ? (
        <Panel>
          <EmptyState icon={Info} title="No partners set up" hint="Partners are added in the database seed for now." />
        </Panel>
      ) : (
        <>
          <PartnerCards partners={partners} ledger={ledger} />
          <SharesEditor partners={partners} />
          <AllocatePanel today={today} />
          <Statement partners={partners} ledger={ledger} />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function PartnerCards({ partners, ledger }: { partners: FinPartner[]; ledger: FinPartnerLedgerEntry[] }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
      {partners.map((p) => {
        const mine = ledger.filter((e) => e.partner_id === p.id);
        const sum = (kind: PartnerEntryKind) =>
          mine.filter((e) => e.kind === kind && e.status === "posted").reduce((s, e) => s + e.amount_minor, 0);
        const balance = partnerBalance(mine);
        return (
          <section key={p.id} className="rounded-lg border border-line bg-surface px-4 py-3.5">
            <header className="flex items-center justify-between gap-2">
              <h2 className="min-w-0 truncate text-sm font-semibold text-ink">{p.name}</h2>
              <div className="flex items-center gap-1.5">
                {!p.active && <Badge tone="faint">Inactive</Badge>}
                <Badge tone="info">{formatBp(p.profit_share_bp)} of profit</Badge>
              </div>
            </header>
            <p className="mt-3 text-xs text-muted">
              {balance === 0 ? "Settled" : balance > 0 ? "Company owes partner" : "Partner owes company"}
            </p>
            <p className="text-2xl font-semibold tracking-tight">
              <Money minor={Math.abs(balance)} currency="TRY" tone={balance < 0 ? "expense" : "plain"} />
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[calc(13px*var(--text-scale,1))]">
              <Row label="Capital in" minor={sum("capital_in")} />
              <Row label="Draws" minor={Math.abs(sum("draw"))} />
              <Row label="Profit allocated" minor={sum("profit_allocation")} />
              <Row label="Adjustments" minor={sum("adjustment")} signed />
            </dl>
          </section>
        );
      })}
    </div>
  );
}

function Row({ label, minor, signed }: { label: string; minor: number; signed?: boolean }) {
  return (
    <>
      <dt className="text-faint">{label}</dt>
      <dd className="text-right text-ink">
        <Money minor={minor} currency="TRY" signed={signed} />
      </dd>
    </>
  );
}

// ---------------------------------------------------------------------------

/** Percent string → basis points. Percentages are not money; rounding to 0.01% is the contract. */
function toBp(percent: string): number {
  const n = Number(percent);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function SharesEditor({ partners }: { partners: FinPartner[] }) {
  const active = partners.filter((p) => p.active);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(active.map((p) => [p.id, (p.profit_share_bp / 100).toFixed(2)]))
  );
  const { run, pending } = useAction();

  const total = active.reduce((s, p) => s + toBp(values[p.id] ?? "0"), 0);
  // Partners hold up to 100%; the remainder is retained by the company.
  const valid = total <= 10000;
  const retained = 10000 - total;
  const unchanged = active.every((p) => toBp(values[p.id] ?? "0") === p.profit_share_bp);

  return (
    <Panel>
      <PanelHeader
        title="Profit shares"
        summary="Each partner's share of the whole profit. What's left stays with the company. Applies to the next allocation."
      />
      <div className="space-y-4 px-4 py-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {active.map((p) => (
            <Field key={p.id} label={p.name} htmlFor={`share-${p.id}`}>
              <NumberInput
                id={`share-${p.id}`}
                name={`share_${p.id}`}
                suffix="%"
                defaultValue={(p.profit_share_bp / 100).toFixed(2)}
                onValueChange={(v) => setValues((s) => ({ ...s, [p.id]: v }))}
              />
            </Field>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Always rendered so saving or fixing the total never moves the layout. */}
          <p
            aria-live="polite"
            className={`tabular-nums text-[calc(13px*var(--text-scale,1))] ${valid ? "text-faint" : "text-danger"}`}
          >
            {valid ? (
              <>
                Partners {(total / 100).toFixed(2)}% ·{" "}
                <span className="text-ink">Company keeps {(retained / 100).toFixed(2)}%</span>
              </>
            ) : (
              `Partners ${(total / 100).toFixed(2)}%. That's more than 100%.`
            )}
          </p>
          <Button
            variant="primary"
            size="sm"
            disabled={!valid || unchanged || pending}
            onClick={() =>
              run(
                () =>
                  savePartnerSharesAction(
                    active.map((p) => ({ id: p.id, share_bp: toBp(values[p.id] ?? "0") }))
                  ),
                { success: "Profit shares saved." }
              )
            }
          >
            Save shares
          </Button>
        </div>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------

function AllocatePanel({ today }: { today: string }) {
  const months = recentMonths(today, 36);
  const [from, setFrom] = useState(previousMonth(today));
  const [to, setTo] = useState(previousMonth(today));
  const [preview, setPreview] = useState<AllocationPreview | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const ticket = useRef(0);
  const { run, pending } = useAction();

  async function refresh(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    const mine = ++ticket.current;
    setPreview(null);
    setLoading(true);
    try {
      const result = await previewAllocationAction(nextFrom, nextTo);
      if (mine === ticket.current) setPreview(result);
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }

  const ready = preview?.ok && !preview.alreadyAllocated && !preview.blocked;

  return (
    <Panel>
      <PanelHeader
        title="Allocate profit for a period"
        summary="Splits the period's profit by the shares above and writes one entry per partner. The company's part stays in the company."
      />
      <div className="space-y-4 px-4 py-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="From month" htmlFor="alloc-from">
            <Dropdown
              id="alloc-from"
              value={from}
              onChange={(v) => void refresh(v, v > to ? v : to)}
              options={months}
              searchThreshold={0}
            />
          </Field>
          <Field label="To month" htmlFor="alloc-to">
            <Dropdown
              id="alloc-to"
              value={to}
              onChange={(v) => void refresh(v < from ? v : from, v)}
              options={months}
              searchThreshold={0}
            />
          </Field>
        </div>

        {/* Fixed-height result well: the preview fills it, nothing below moves. */}
        <div className="min-h-44 rounded-md border border-line bg-raised/30 px-4 py-3" aria-live="polite">
          {loading ? (
            <p className="text-sm text-faint">Working it out…</p>
          ) : !preview ? (
            <p className="text-sm text-faint">
              Choose a period to see its profit and how it splits. Profit is income minus expenses,
              without KDV. Partner draws and capital are not expenses.
            </p>
          ) : !preview.ok ? (
            <p className="text-sm text-danger">{preview.message}</p>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted">
                {monthName(from)}
                {from !== to ? ` to ${monthName(to)}` : ""}: profit
              </p>
              <p className="text-xl font-semibold tracking-tight">
                <Money minor={preview.profitMinor} currency="TRY" tone="auto" />
              </p>
              {preview.alreadyAllocated && (
                <p className="text-sm text-amber">
                  This period was already allocated. Reverse its entries below first if it needs redoing.
                </p>
              )}
              {preview.blocked && <p className="text-sm text-muted">{preview.blocked}</p>}
              {!preview.blocked && (
                <ul className="divide-y divide-line/60 text-sm">
                  {preview.split.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate text-ink">
                        {s.name} <span className="text-faint">({formatBp(s.shareBp)})</span>
                      </span>
                      <Money minor={s.amountMinor} currency="TRY" />
                    </li>
                  ))}
                  {preview.retainedBp > 0 && (
                    <li className="flex items-center justify-between gap-3 py-1.5">
                      <span className="min-w-0 truncate text-muted">
                        Kept by the company <span className="text-faint">({formatBp(preview.retainedBp)})</span>
                      </span>
                      <span className="text-muted">
                        <Money minor={preview.retainedMinor} currency="TRY" />
                      </span>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <Button variant="primary" size="sm" disabled={!ready || pending} onClick={() => setConfirming(true)}>
            Allocate profit
          </Button>
        </div>
      </div>
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Allocate this period's profit?"
        message="One ledger entry is written for each partner. They can be reversed afterwards, never deleted."
        confirmLabel="Allocate"
        onConfirm={() =>
          run(() => allocateProfitAction(from, to), {
            success: "Profit allocated.",
            onSuccess: () => void refresh(from, to),
          })
        }
      />
    </Panel>
  );
}

// ---------------------------------------------------------------------------

function Statement({ partners, ledger }: { partners: FinPartner[]; ledger: FinPartnerLedgerEntry[] }) {
  const [partnerId, setPartnerId] = useState("");
  const { run } = useAction();
  const names = new Map(partners.map((p) => [p.id, p.name]));
  const reversed = new Set(ledger.filter((e) => e.reverses_id).map((e) => e.reverses_id));

  const rows = ledger.filter((e) => !partnerId || e.partner_id === partnerId);
  const withBalance = rows.map((e, i) => ({
    entry: e,
    balance: rows
      .slice(0, i + 1)
      .reduce((sum, r) => (r.status === "posted" ? sum + r.amount_minor : sum), 0),
  }));
  const view = [...withBalance].reverse();

  return (
    <Panel>
      <PanelHeader
        title="Statement"
        summary={partnerId ? `${names.get(partnerId)}, with running balance` : "Every partner, newest first"}
        action={
          <Dropdown
            value={partnerId}
            onChange={setPartnerId}
            options={[{ value: "", label: "All partners" }, ...partners.map((p) => ({ value: p.id, label: p.name }))]}
            searchThreshold={0}
            className="w-44"
          />
        }
      />
      {view.length === 0 ? (
        <EmptyState icon={Info} title="No entries yet" hint="Capital, draws and allocations show up here." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[38rem] text-sm">
            <caption className="sr-only">Partner ledger</caption>
            <thead>
              <tr className="border-b border-line text-left text-xs text-faint">
                <th scope="col" className="px-4 py-2 font-medium">Date</th>
                <th scope="col" className="px-3 py-2 font-medium">Partner</th>
                <th scope="col" className="px-3 py-2 font-medium">Entry</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Amount</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {partnerId ? "Balance" : <span className="sr-only">Balance</span>}
                </th>
                <th scope="col" className="w-24 px-4 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {view.map(({ entry: e, balance }) => {
                const canReverse = e.status === "posted" && !e.reverses_id && !reversed.has(e.id);
                return (
                  <tr key={e.id} className="border-b border-line/60 last:border-0 align-top">
                    <td className="whitespace-nowrap px-4 py-2 tabular-nums text-muted">{formatDateTR(e.entry_date)}</td>
                    <td className="px-3 py-2 text-ink">{names.get(e.partner_id) ?? "Unknown"}</td>
                    <td className="px-3 py-2">
                      <span className="text-ink">{KIND_LABEL[e.kind]}</span>
                      {e.reverses_id && <Badge tone="faint" className="ml-1.5">Reversal</Badge>}
                      {reversed.has(e.id) && <Badge tone="faint" className="ml-1.5">Reversed</Badge>}
                      {(e.period_start || e.note) && (
                        <p className="mt-0.5 max-w-xs truncate text-xs text-faint">
                          {e.period_start && e.period_end
                            ? `${formatDateTR(e.period_start)} to ${formatDateTR(e.period_end)}`
                            : e.note}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right"><Money minor={e.amount_minor} currency="TRY" signed tone="auto" /></td>
                    <td className="px-3 py-2 text-right text-muted">
                      {partnerId ? <Money minor={balance} currency="TRY" /> : null}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {canReverse && (
                        <ConfirmButton
                          variant="ghost"
                          size="sm"
                          confirmLabel="Sure?"
                          sheetTitle="Reverse this entry?"
                          sheetMessage="A new entry that cancels it is added. The original stays on the record."
                          sheetConfirmLabel="Reverse"
                          onConfirm={() => run(() => reversePartnerEntryAction(e.id), { success: "Entry reversed." })}
                        >
                          Reverse
                        </ConfirmButton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
