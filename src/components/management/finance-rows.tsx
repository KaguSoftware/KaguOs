"use client";

import { useState } from "react";
import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { Check, ChevronRight, Pause, Pencil, RotateCcw, Trash2 } from "lucide-react";
import {
  deleteRecurring,
  deleteTransaction,
  setRecurringCanceled,
  setTransactionPaid,
} from "@/lib/actions/management";
import { Badge } from "@/components/ui/badge";
import { Button, ConfirmButton } from "@/components/ui/button";
import { ConfirmSheet, MoreButton, type SheetAction } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import { useConfirm } from "@/lib/use-confirm";
import {
  billingScheduleLabel,
  monthlyAmount,
  nextBillingOn,
  formatTRY,
  toTRY,
  type FxRates,
} from "@/lib/finance";
import { cn, formatDate, formatMoney } from "@/lib/utils";
import type { RecurringItem, Transaction } from "@/lib/types";
import { usePendingPush } from "@/components/shell/route-progress";

/*
 * Each transaction renders in one of two shapes, picked by breakpoint in
 * panels.tsx: a table row from md up (unchanged), and below md a two-line cell
 * (who + amount, then date / status / note) that taps through to the edit page
 * with every other verb behind one ⋯ (an ActionSheet). Recurring rows do the
 * same inside one <li>. Both shapes share one set of verbs, below, so the ⋯
 * sheet on a phone and the one that replaces the icon buttons on a touch
 * tablet can't drift apart.
 */

const EDIT_LINK =
  "inline-flex h-7 items-center rounded-md px-2 text-muted transition-colors duration-150 hover:bg-raised hover:text-ink";

/** The verbs of one transaction, plus the phone's delete confirm sheet. */
function useTransactionActions(transaction: Transaction) {
  const push = usePendingPush();
  const { pending, run } = useAction();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const paid = transaction.status === "paid";
  const editHref = `/management/finance/transactions/${transaction.id}`;

  const togglePaid = () =>
    run(() => setTransactionPaid(transaction.id, !paid), {
      success: paid ? "Marked pending." : "Marked paid.",
    });
  const remove = () =>
    run(() => deleteTransaction(transaction.id), { success: "Transaction deleted." });

  const actions: SheetAction[] = [
    {
      label: paid ? "Reopen" : "Mark paid",
      icon: paid ? <RotateCcw /> : <Check />,
      disabled: pending,
      onSelect: togglePaid,
    },
    { label: "Edit", icon: <Pencil />, onSelect: () => push(editHref) },
    {
      label: "Delete",
      icon: <Trash2 />,
      destructive: true,
      disabled: pending,
      onSelect: () => setConfirmingDelete(true),
    },
  ];

  // Named, with the amount and date, so the sheet says which row goes. Shared
  // by the ⋯ sheet and the touch tablet's ConfirmButton.
  const deleteCopy = {
    title: `Delete “${transactionTitle(transaction)}”?`,
    message: `${transaction.type === "income" ? "+" : "−"}${formatMoney(
      Number(transaction.amount),
      transaction.currency
    )} on ${formatDate(transaction.occurred_on)} leaves the ledger and every total. This can't be undone.`,
  };

  const confirmSheet = (
    <ConfirmSheet
      open={confirmingDelete}
      onClose={() => setConfirmingDelete(false)}
      title={deleteCopy.title}
      message={deleteCopy.message}
      confirmLabel="Delete"
      destructive
      onConfirm={remove}
    />
  );

  return { pending, paid, editHref, togglePaid, remove, actions, confirmSheet, deleteCopy };
}

/** Who the money came from or went to, for the phone cell's first line. */
function transactionTitle(transaction: Transaction) {
  return (
    transaction.client ||
    transaction.notes ||
    (transaction.type === "income" ? "Incoming payment" : "Outgoing payment")
  );
}

function SignedAmount({ transaction }: { transaction: Transaction }) {
  const income = transaction.type === "income";
  return (
    <>
      {income ? "+" : "−"}
      {formatMoney(Number(transaction.amount), transaction.currency)}
    </>
  );
}

export function TransactionRow({ transaction }: { transaction: Transaction }) {
  const { pending, paid, editHref, togglePaid, remove, actions, confirmSheet, deleteCopy } =
    useTransactionActions(transaction);
  const income = transaction.type === "income";

  return (
    <tr className="transition-colors duration-150 hover:bg-raised/60">
      <td className="px-4 py-2.5 font-mono text-xs text-faint">
        {formatDate(transaction.occurred_on)}
      </td>
      <td className="px-4 py-2.5">
        <Badge tone={income ? "green" : "danger"}>{income ? "in" : "out"}</Badge>
      </td>
      <td
        className={cn(
          "px-4 py-2.5 text-end font-mono text-sm",
          income ? "text-primary-dim" : "text-danger",
          // Pending money isn't real yet — the amount recedes until it settles,
          // so a column of figures reads as "what actually moved" at a glance.
          !paid && "opacity-60"
        )}
      >
        <SignedAmount transaction={transaction} />
      </td>
      <td className="px-4 py-2.5">
        {/* Paid is the quiet default state of this table; only pending needs
            to be loud (amber = "waiting on something", same as everywhere
            else in the app). */}
        <Badge tone={paid ? "faint" : "amber"}>{paid ? "paid" : "pending"}</Badge>
      </td>
      <td className="max-w-40 truncate px-4 py-2.5 text-sm text-muted">
        {transaction.client || "—"}
      </td>
      <td className="max-w-56 truncate px-4 py-2.5 text-[calc(13px*var(--text-scale,1))] text-faint">
        {transaction.notes || ""}
      </td>
      <td className="px-4 py-2.5 text-end">
        <span className="inline-flex items-center gap-1">
          {/* The one-click settle, mirroring the recurring row's status pill.
              Shown as words, not an icon — "Mark paid" is the whole point of
              the feature and shouldn't hide behind hover-discovery. */}
          <Button variant="ghost" size="sm" disabled={pending} onClick={togglePaid}>
            {paid ? "Reopen" : "Mark paid"}
          </Button>
          {/* A touch tablet keeps the table but trades the two tiny icons for
              one 44px ⋯ (the same verbs as the phone cell). */}
          <Link href={editHref} title="Edit transaction" className={cn(EDIT_LINK, "touch:hidden")}>
            <Pencil className="size-3.5" aria-hidden />
            <span className="sr-only">Edit transaction</span>
            <LinkPending />
          </Link>
          <ConfirmButton
            size="sm"
            disabled={pending}
            confirmLabel="Delete?"
            sheetTitle={deleteCopy.title}
            sheetMessage={deleteCopy.message}
            className="touch:hidden"
            onConfirm={remove}
          >
            <Trash2 className="size-3.5" aria-hidden />
            <span className="sr-only">Delete transaction</span>
          </ConfirmButton>
          <MoreButton
            className="hidden touch:inline-flex"
            label={`Actions for ${transactionTitle(transaction)}`}
            title={transactionTitle(transaction)}
            actions={actions}
          />
        </span>
        {confirmSheet}
      </td>
    </tr>
  );
}

/**
 * A transaction below md: who and how much on the first line, when / whether
 * it's settled / the note on the second. The cell opens the edit page; Mark
 * paid, Edit and Delete sit behind the ⋯, and Delete asks first.
 */
export function TransactionCell({ transaction }: { transaction: Transaction }) {
  const { pending, paid, editHref, actions, confirmSheet } =
    useTransactionActions(transaction);
  const income = transaction.type === "income";
  const title = transactionTitle(transaction);
  // The note gets its own spot only when the client took the title.
  const note = transaction.client ? transaction.notes : null;

  return (
    <li className="flex items-center gap-1 pe-2">
      <Link
        href={editHref}
        className="chrome pressable flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2.5 ps-4 transition-colors duration-150 hover:bg-raised/60 active:bg-raised/60"
      >
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          <span className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-sm text-ink">{title}</span>
            <span
              className={cn(
                "shrink-0 font-mono text-sm",
                income ? "text-primary-dim" : "text-danger",
                !paid && "opacity-60"
              )}
            >
              <SignedAmount transaction={transaction} />
            </span>
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-faint">
            <span className="shrink-0 font-mono">{formatDate(transaction.occurred_on)}</span>
            {!paid && <Badge tone="amber">pending</Badge>}
            {note && <span className="min-w-0 truncate">· {note}</span>}
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-faint rtl:-scale-x-100" />
        <LinkPending />
      </Link>
      <MoreButton
        label={`Actions for ${title}`}
        title={title}
        actions={actions}
        disabled={pending}
      />
      {confirmSheet}
    </li>
  );
}

export function RecurringRow({
  item,
  rates,
}: {
  item: RecurringItem;
  rates: FxRates;
}) {
  const push = usePendingPush();
  const { pending, run } = useAction();
  const income = item.type === "income";
  const active = item.canceled_on === null;
  const editHref = `/management/finance/recurring/${item.id}`;

  const deactivate = () =>
    run(() => setRecurringCanceled(item.id, true), { success: "Marked canceled." });
  const reactivate = () =>
    run(() => setRecurringCanceled(item.id, false), { success: "Reactivated." });
  const remove = () =>
    run(() => deleteRecurring(item.id), { success: "Recurring item deleted." });

  const deactivateCopy = {
    title: `Deactivate “${item.name}”?`,
    message: "It stops billing and drops out of the monthly totals until you reactivate it.",
    confirmLabel: "Deactivate",
  };
  const deleteCopy = {
    title: `Delete “${item.name}”?`,
    message: "It goes with its whole billing schedule and leaves every total. This can't be undone.",
  };
  // The pill's own confirm: click-again on desktop, a confirm sheet on touch.
  const { armed, trigger: confirmCancel, sheetProps } = useConfirm(
    deactivate,
    3000,
    deactivateCopy
  );
  // The ⋯ sheet's confirms (phone, touch tablet). One sheet per verb, each with
  // fixed copy: a single sheet whose words came from a nulled "which verb"
  // state flipped its title mid-exit (Delete → Deactivate) as it slid away.
  const [askingDeactivate, setAskingDeactivate] = useState(false);
  const [askingDelete, setAskingDelete] = useState(false);

  const actions: SheetAction[] = [
    { label: "Edit", icon: <Pencil />, onSelect: () => push(editHref) },
    active
      ? {
          label: "Deactivate",
          icon: <Pause />,
          disabled: pending,
          onSelect: () => setAskingDeactivate(true),
        }
      : { label: "Reactivate", icon: <RotateCcw />, disabled: pending, onSelect: reactivate },
    {
      label: "Delete",
      icon: <Trash2 />,
      destructive: true,
      disabled: pending,
      onSelect: () => setAskingDelete(true),
    },
  ];

  const monthlyTRY = toTRY(monthlyAmount(item), item.currency, rates);
  const monthlyLabel = monthlyTRY !== null ? `${formatTRY(monthlyTRY)}/mo` : "no rate";
  const nextBill = nextBillingOn(item);
  const amount = (
    <span className={cn("font-mono text-sm", income ? "text-primary-dim" : "text-danger")}>
      {income ? "+" : "−"}
      {formatMoney(Number(item.amount), item.currency)}
      <span className="text-xs text-faint">/{item.cadence === "monthly" ? "mo" : "yr"}</span>
    </span>
  );

  return (
    <li className={cn("px-4 py-3 max-md:p-0 max-md:pe-2", !active && "opacity-60")}>
      {/* md+: the original single line. */}
      <div className="hidden flex-wrap items-center gap-x-4 gap-y-2 md:flex">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-ink">{item.name}</p>
          <p className="mt-0.5 text-xs text-faint">
            {item.counterparty && `${item.counterparty} · `}
            {billingScheduleLabel(item)} · since {formatDate(item.started_on)}
            {!active && ` · canceled ${formatDate(item.canceled_on)}`}
          </p>
        </div>
        {amount}
        <span className="w-24 text-end font-mono text-xs text-muted">{monthlyLabel}</span>
        {/* The date the money next leaves, next to the amount that leaves —
            the pair is the question this list gets asked. A canceled item has
            no next bill, and says so rather than showing a date that will
            never happen. */}
        <span className="w-28 whitespace-nowrap text-end text-xs text-faint">
          {nextBill ? (
            <>
              next <span className="text-muted">{formatDate(nextBill)}</span>
            </>
          ) : (
            "—"
          )}
        </span>
        {/* The status pill IS the switch. Cancelling stops live billing, so
            the green pill arms first and asks — a stray click on a row full of
            small controls shouldn't silently kill a subscription. Reactivating
            is harmless and stays one click. */}
        <Badge
          tone={active ? (armed ? "amber" : "green") : "faint"}
          disabled={pending}
          title={active ? "Deactivate this recurring item" : "Reactivate this recurring item"}
          onClick={active ? confirmCancel : reactivate}
        >
          {active ? (armed ? "deactivate?" : "active") : "canceled"}
        </Badge>
        <Link href={editHref} title="Edit recurring item" className={cn(EDIT_LINK, "touch:hidden")}>
          <Pencil className="size-3.5" aria-hidden />
          <span className="sr-only">Edit recurring item</span>
          <LinkPending />
        </Link>
        <ConfirmButton
          size="sm"
          disabled={pending}
          confirmLabel="Delete?"
          sheetTitle={deleteCopy.title}
          sheetMessage={deleteCopy.message}
          className="touch:hidden"
          onConfirm={remove}
        >
          <Trash2 className="size-3.5" aria-hidden />
          <span className="sr-only">Delete recurring item</span>
        </ConfirmButton>
        <MoreButton
          className="hidden touch:inline-flex"
          label={`Actions for ${item.name}`}
          title={item.name}
          actions={actions}
        />
      </div>

      {/* Below md: a fixed two-line cell. Name and amount, then when it next
          bills (or when it was canceled) with the rest of the schedule, and
          the TL-per-month figure aligned under the amount. Nothing floats in
          fixed-width spans, so there are no holes at phone width. Like
          TransactionCell, the cell is a link to the edit page with a chevron,
          and the ⋯ sits beside it as a sibling, never inside it. */}
      <div className="flex items-center gap-1 md:hidden">
        <Link
          href={editHref}
          className="chrome pressable flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2.5 ps-4 transition-colors duration-150 hover:bg-raised/60 active:bg-raised/60"
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 truncate text-sm font-medium text-ink">{item.name}</p>
              <span className="shrink-0">{amount}</span>
            </div>
            <div className="mt-0.5 flex items-start justify-between gap-3 text-xs text-faint">
              <p className="line-clamp-2 min-w-0">
                {active ? (
                  nextBill && (
                    <>
                      next <span className="text-muted">{formatDate(nextBill)}</span> ·{" "}
                    </>
                  )
                ) : (
                  <span className="text-muted">canceled {formatDate(item.canceled_on)} · </span>
                )}
                {item.counterparty && `${item.counterparty} · `}
                {billingScheduleLabel(item)} · since {formatDate(item.started_on)}
              </p>
              <span className="shrink-0 font-mono text-muted">{monthlyLabel}</span>
            </div>
          </div>
          <ChevronRight aria-hidden className="size-4 shrink-0 text-faint rtl:-scale-x-100" />
          <LinkPending />
        </Link>
        <MoreButton label={`Actions for ${item.name}`} title={item.name} actions={actions} />
      </div>

      <ConfirmSheet {...sheetProps} />
      <ConfirmSheet
        open={askingDeactivate}
        onClose={() => setAskingDeactivate(false)}
        destructive
        {...deactivateCopy}
        onConfirm={deactivate}
      />
      <ConfirmSheet
        open={askingDelete}
        onClose={() => setAskingDelete(false)}
        destructive
        {...deleteCopy}
        confirmLabel="Delete"
        onConfirm={remove}
      />
    </li>
  );
}
