"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Wallet } from "lucide-react";
import { Button, ConfirmButton } from "@/components/ui/button";
import { CreateForm, CreateOverlay } from "@/components/ui/create";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Dropdown } from "@/components/ui/dropdown";
import { DatePicker } from "@/components/ui/date-picker";
import { NumberInput } from "@/components/ui/number-input";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { AmountInput, Money, StatusChip } from "@/components/finance/shell";
import { useAction } from "@/lib/use-action";
import { recordProjectPayoutAction, saveProjectShareAction, setPayoutBasisAction } from "@/lib/fin/actions/shares";
import { reversePartnerEntryAction } from "@/lib/fin/actions/partners";
import { formatBp, formatDateTR } from "@/lib/fin/format";
import type { PayoutRow, ProjectBasis } from "@/lib/fin/payouts";
import type { FinPartnerLedgerEntry, PayoutBasis } from "@/lib/fin/types";

const BASIS_OPTIONS = [
  { value: "revenue", label: "Share of income", hint: "Money in for this project, KDV excluded" },
  { value: "profit", label: "Share of profit", hint: "Money in less the costs tagged to this project" },
];

type Person = { id: string; name: string };
type Editing = { kind: "share"; partnerId: string | null } | { kind: "payout"; partnerId: string | null } | null;

/**
 * Who gets what from this project: each person's share, what that has earned
 * so far, what was paid out and what is still owed. All in TRY.
 */
export function TeamSharesSection({
  projectId,
  basis,
  rows,
  people,
  shares,
  payouts,
}: {
  projectId: string;
  basis: ProjectBasis;
  rows: PayoutRow[];
  people: Person[];
  shares: { partner_id: string; share_bp: number; active: boolean; notes: string | null }[];
  payouts: FinPartnerLedgerEntry[];
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [editing, setEditing] = useState<Editing>(null);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const shareOf = new Map(shares.map((s) => [s.partner_id, s]));
  const totalBp = shares.filter((s) => s.active).reduce((s, x) => s + x.share_bp, 0);
  const owedTotal = rows.reduce((s, r) => s + Math.max(0, r.owedMinor), 0);
  const reversed = new Set(payouts.map((p) => p.reverses_id).filter(Boolean));
  const close = () => setEditing(null);
  const done = () => {
    setEditing(null);
    router.refresh();
  };

  const currentShare = editing?.kind === "share" && editing.partnerId ? shareOf.get(editing.partnerId) : undefined;

  return (
    <Panel>
      <PanelHeader
        title="Team shares"
        summary={
          rows.length
            ? `${formatBp(totalBp)} of ${basis.basis === "profit" ? "profit" : "income"} shared · ${owedTotal > 0 ? "still owed" : "nothing owed"}`
            : undefined
        }
        action={
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing({ kind: "payout", partnerId: null })} disabled={rows.length === 0}>
              <Wallet className="size-3.5" aria-hidden />
              Record payout
            </Button>
            <Button type="button" size="sm" onClick={() => setEditing({ kind: "share", partnerId: null })}>
              <Plus className="size-3.5" aria-hidden />
              Add share
            </Button>
          </div>
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 text-sm">
        <div className="min-w-0">
          <p className="text-muted">
            {basis.basis === "profit" ? "Profit so far" : "Income so far"}:{" "}
            <Money minor={basis.basisMinor} currency="TRY" tone="auto" />
          </p>
          <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
            Posted income <Money minor={basis.incomeMinor} currency="TRY" /> · tagged costs <Money minor={basis.costMinor} currency="TRY" />. KDV excluded.
          </p>
        </div>
        <div className="w-52">
          <Dropdown
            value={basis.basis}
            onChange={(v) => run(() => setPayoutBasisAction(projectId, v as PayoutBasis), { onSuccess: () => router.refresh() })}
            options={BASIS_OPTIONS}
            searchThreshold={0}
            disabled={pending}
            aria-label="What shares are a cut of"
          />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-6 text-sm text-faint">No shares yet. Add each person&apos;s percentage of this project.</p>
      ) : (
        <>
          <div className="hidden grid-cols-[1.4fr_0.7fr_1fr_1fr_1fr_auto] gap-x-4 border-b border-line px-4 py-2 text-[calc(11px*var(--text-scale,1))] font-medium tracking-wide text-faint uppercase md:grid">
            <span>Person</span>
            <span className="text-right">Share</span>
            <span className="text-right">Earned</span>
            <span className="text-right">Paid</span>
            <span className="text-right">Owed</span>
            <span className="sr-only">Edit</span>
          </div>
          <ul>
            {rows.map((r) => (
              <li
                key={r.partnerId}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 text-sm last:border-b-0 md:grid-cols-[1.4fr_0.7fr_1fr_1fr_1fr_auto]"
              >
                <p className="flex min-w-0 items-center gap-2 font-medium text-ink">
                  <span className="truncate">{r.name}</span>
                  {!r.active && <StatusChip tone="faint">Off</StatusChip>}
                </p>
                <p className="text-right tabular-nums text-muted">{formatBp(r.shareBp)}</p>
                <p className="md:text-right"><span className="text-faint md:hidden">Earned </span><Money minor={r.earnedMinor} currency="TRY" /></p>
                <p className="text-right"><span className="text-faint md:hidden">Paid </span><Money minor={r.paidMinor} currency="TRY" /></p>
                <p className="font-medium md:text-right">
                  <span className="font-normal text-faint md:hidden">Owed </span>
                  <Money minor={r.owedMinor} currency="TRY" tone={r.owedMinor < 0 ? "expense" : "plain"} />
                </p>
                <div className="flex justify-end gap-1">
                  <Button type="button" variant="ghost" size="sm" aria-label={`Record a payout to ${r.name}`} onClick={() => setEditing({ kind: "payout", partnerId: r.partnerId })}>
                    <Wallet className="size-3.5" aria-hidden />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" aria-label={`Edit ${r.name}'s share`} onClick={() => setEditing({ kind: "share", partnerId: r.partnerId })}>
                    <Pencil className="size-3.5" aria-hidden />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {payouts.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-4 py-2 text-[calc(13px*var(--text-scale,1))] text-muted hover:text-ink">
            Payouts on this project ({payouts.length})
          </summary>
          <ul>
            {payouts.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 border-t border-line px-4 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate text-ink">
                    {names.get(p.partner_id) ?? "Unknown person"}
                    {p.reverses_id ? " · reversal" : ""}
                  </span>
                  <span className="text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
                    {formatDateTR(p.entry_date)}
                    {p.note ? ` · ${p.note}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Money minor={-p.amount_minor} currency="TRY" />
                  {p.status === "posted" && !p.reverses_id && !reversed.has(p.id) && (
                    <ConfirmButton
                      variant="ghost"
                      size="sm"
                      confirmLabel="Sure?"
                      sheetTitle="Reverse this payout?"
                      sheetMessage="A new entry that cancels it is added. The original stays on the record."
                      sheetConfirmLabel="Reverse"
                      onConfirm={() => run(() => reversePartnerEntryAction(p.id), { success: "Payout reversed.", onSuccess: () => router.refresh() })}
                    >
                      Reverse
                    </ConfirmButton>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing?.kind === "share" && (
        <CreateOverlay
          title={editing.partnerId ? `${names.get(editing.partnerId) ?? "Person"}'s share` : "Add a share"}
          hint="Shares on one project can add up to 100% at most. Turn a share off instead of removing it."
          open
          onClose={close}
        >
          <CreateForm action={saveProjectShareAction} fieldLabels={{ share_percent: "Share" }} submitLabel="Save share" onCancel={close} onDone={done}>
            <input type="hidden" name="fin_project_id" value={projectId} />
            {editing.partnerId ? (
              <input type="hidden" name="partner_id" value={editing.partnerId} />
            ) : (
              <Field label="Person" htmlFor="share-person" hint="Someone new? Add them on the Payouts page first.">
                <Dropdown
                  id="share-person"
                  name="partner_id"
                  options={people.map((p) => ({ value: p.id, label: p.name }))}
                  defaultValue={people.find((p) => !shareOf.has(p.id))?.id ?? people[0]?.id ?? ""}
                />
              </Field>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Share" htmlFor="share-percent">
                <NumberInput
                  id="share-percent"
                  name="share_percent"
                  suffix="%"
                  defaultValue={currentShare ? (currentShare.share_bp / 100).toFixed(2) : ""}
                />
              </Field>
              <Field label="Counts" htmlFor="share-active">
                <Dropdown
                  id="share-active"
                  name="active"
                  options={[
                    { value: "on", label: "On" },
                    { value: "off", label: "Off", hint: "Earns nothing; past payouts stay" },
                  ]}
                  defaultValue={currentShare && !currentShare.active ? "off" : "on"}
                  searchThreshold={0}
                />
              </Field>
            </div>
            <Field label="Note" htmlFor="share-notes">
              <Input id="share-notes" name="notes" maxLength={500} defaultValue={currentShare?.notes ?? ""} placeholder="e.g. Backend work" />
            </Field>
          </CreateForm>
        </CreateOverlay>
      )}

      {editing?.kind === "payout" && (
        <CreateOverlay
          title="Record a payout"
          hint="Money paid to someone for their share of this project, in TRY. It lowers what they are owed, not an account balance. A mistake is fixed by reversing it."
          open
          onClose={close}
        >
          <CreateForm
            action={recordProjectPayoutAction}
            fieldLabels={{ amount: "Amount" }}
            submitLabel="Record payout"
            onCancel={close}
            onDone={done}
          >
            <input type="hidden" name="fin_project_id" value={projectId} />
            <Field label="Person" htmlFor="payout-person">
              <Dropdown
                id="payout-person"
                name="partner_id"
                options={rows.map((r) => ({ value: r.partnerId, label: r.name }))}
                defaultValue={editing.partnerId ?? rows[0]?.partnerId ?? ""}
                searchThreshold={0}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Amount" htmlFor="payout-amount">
                <AmountInput id="payout-amount" name="amount" currency="TRY" />
              </Field>
              <Field label="Paid on" htmlFor="payout-date">
                <DatePicker id="payout-date" name="entry_date" defaultValue="" placeholder="Today" />
              </Field>
            </div>
            <Field label="Note" htmlFor="payout-note">
              <Input id="payout-note" name="note" maxLength={500} placeholder="e.g. Bank transfer, October" />
            </Field>
          </CreateForm>
        </CreateOverlay>
      )}
    </Panel>
  );
}
