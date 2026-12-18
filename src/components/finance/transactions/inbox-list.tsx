"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Field } from "@/components/ui/field";
import { ConfirmSheet } from "@/components/ui/sheet";
import { useAction } from "@/lib/use-action";
import { useConfirm } from "@/lib/use-confirm";
import { AmountInput, FxBadge, Money } from "@/components/finance/shell";
import { confirmPending, voidPending } from "@/lib/fin/actions/inbox";
import { formatDateTR } from "@/lib/fin/format";
import type { FxSource } from "@/lib/fin/types";
import { cn } from "@/lib/utils";

export type InboxItem = {
  id: string;
  title: string;
  note: string | null;
  needsVerification: boolean;
  direction: "in" | "out";
  occurredOn: string;
  amountMinor: number;
  currency: string;
  amountTryMinor: number | null;
  fxRate: string | null;
  fxRateDate: string | null;
  fxSource: FxSource | null;
  accountName: string | null;
  categoryName: string | null;
};

function InboxRow({
  item,
  onGone,
  onBack,
}: {
  item: InboxItem;
  onGone: () => void;
  onBack: () => void;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState<number | null>(item.amountMinor);
  const [date, setDate] = useState(item.occurredOn);

  const skip = useConfirm(
    () => run(() => voidPending(item.id), { optimistic: onGone, rollback: onBack, success: "Skipped.", onSuccess: () => router.refresh() }),
    3000,
    { title: `Skip “${item.title}”?`, confirmLabel: "Skip", message: "This occurrence won't be posted." }
  );

  function confirm() {
    const changed = amount !== item.amountMinor || date !== item.occurredOn;
    run(
      () =>
        confirmPending({
          transactionId: item.id,
          amountMinor: changed && amount ? amount : undefined,
          occurredOn: changed ? date : undefined,
        }),
      { optimistic: onGone, rollback: onBack, success: "Confirmed.", onSuccess: () => router.refresh() }
    );
  }

  const signed = item.direction === "in" ? item.amountMinor : -item.amountMinor;
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <p className="truncate text-sm font-medium text-ink">{item.title}</p>
          <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
            <span className="tabular-nums">{formatDateTR(item.occurredOn)}</span>
            {[item.accountName, item.categoryName].filter(Boolean).map((s) => ` · ${s}`)}
          </p>
          {item.needsVerification && (
            <p className="text-[calc(12px*var(--text-scale,1))] text-amber">Amount to verify</p>
          )}
          {item.note && <p className="text-[calc(12px*var(--text-scale,1))] text-faint">{item.note}</p>}
        </div>
        <div className="text-right text-sm">
          <Money minor={signed} currency={item.currency} tone="auto" />
          {item.currency !== "TRY" && (
            <div className="text-[calc(12px*var(--text-scale,1))] text-faint">
              ≈ <Money minor={item.amountTryMinor} currency="TRY" />
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="primary" size="sm" onClick={confirm} disabled={pending || (editing && !amount)}>
            <Check className="size-3.5" aria-hidden />
            Confirm
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-label="Edit amount or date"
            aria-expanded={editing}
            onClick={() => setEditing((v) => !v)}
          >
            <Pencil className="size-3.5" aria-hidden />
          </Button>
          <Button variant="ghost" size="sm" onClick={skip.trigger} disabled={pending} aria-label="Skip this occurrence">
            <X className="size-3.5" aria-hidden />
            {skip.armed ? "Sure?" : "Skip"}
          </Button>
          <ConfirmSheet {...skip.sheetProps} />
        </div>
      </div>
      {item.currency !== "TRY" && item.fxSource && (
        <FxBadge className="mt-1" rate={item.fxRate} rateDate={item.fxRateDate} source={item.fxSource} currency={item.currency} />
      )}
      {editing && (
        <div className={cn("mt-3 grid gap-3 rounded-md border border-line bg-surface p-3 sm:max-w-lg sm:grid-cols-2")}>
          <Field label="Actual amount" htmlFor={`amt-${item.id}`}>
            <AmountInput id={`amt-${item.id}`} name="amount" currency={item.currency} defaultMinor={item.amountMinor} onMinorChange={setAmount} />
          </Field>
          <Field label="Actual date" htmlFor={`date-${item.id}`}>
            <DatePicker id={`date-${item.id}`} name="date" value={date} onChange={(v) => setDate(v || item.occurredOn)} />
          </Field>
        </div>
      )}
    </li>
  );
}

export function InboxList({ items }: { items: InboxItem[] }) {
  const [gone, setGone] = useState<Set<string>>(new Set());
  const visible = items.filter((i) => !gone.has(i.id));
  if (visible.length === 0) return null;
  return (
    <ul className="divide-y divide-line">
      {visible.map((item) => (
        <InboxRow
          key={item.id}
          item={item}
          onGone={() => setGone((s) => new Set(s).add(item.id))}
          onBack={() =>
            setGone((s) => {
              const n = new Set(s);
              n.delete(item.id);
              return n;
            })
          }
        />
      ))}
    </ul>
  );
}
