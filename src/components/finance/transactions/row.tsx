import Link from "next/link";
import { ArrowLeftRight, ChevronRight } from "lucide-react";
import { LinkPending } from "@/components/shell/route-progress";
import { Money, TransactionStatusChip } from "@/components/finance/shell";
import { formatDateTR } from "@/lib/fin/format";
import type { FinTransaction } from "@/lib/fin/types";
import { cn } from "@/lib/utils";

const T12 = "text-[calc(12px*var(--text-scale,1))]";

export type TxLookup = {
  accounts: Map<string, string>;
  categories: Map<string, string>;
  counterparties: Map<string, string>;
};

/** One ledger line: date, what it was, where it moved, status, amount. */
export function TransactionRow({ tx, lookup }: { tx: FinTransaction; lookup: TxLookup }) {
  const signed = tx.direction === "in" ? tx.amount_minor : tx.direction === "out" ? -tx.amount_minor : tx.amount_minor;
  const title =
    tx.description ||
    (tx.counterparty_id ? lookup.counterparties.get(tx.counterparty_id) : null) ||
    (tx.category_id ? lookup.categories.get(tx.category_id) : null) ||
    (tx.direction === "transfer" ? "Transfer" : "Untitled");
  const meta = [
    tx.direction === "transfer"
      ? `${lookup.accounts.get(tx.account_id ?? "") ?? "?"} → ${lookup.accounts.get(tx.counter_account_id ?? "") ?? "?"}`
      : tx.account_id
        ? lookup.accounts.get(tx.account_id)
        : null,
    tx.category_id ? lookup.categories.get(tx.category_id) : null,
    tx.description && tx.counterparty_id ? lookup.counterparties.get(tx.counterparty_id) : null,
  ].filter(Boolean);
  return (
    <li>
      <Link
        href={`/finance/transactions/${tx.id}`}
        className="chrome pressable-row flex min-h-14 items-center gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-raised"
      >
        <span className={cn("w-[5.25rem] shrink-0 tabular-nums text-muted max-sm:hidden", T12)}>{formatDateTR(tx.occurred_on)}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            {tx.direction === "transfer" && <ArrowLeftRight className="size-3.5 shrink-0 text-faint" aria-hidden />}
            <span className={cn("truncate text-sm text-ink", tx.status === "void" && "line-through opacity-60")}>
              {title}
            </span>
            {tx.reverses_id && <span className={cn("shrink-0 text-faint", T12)}>reversal</span>}
          </span>
          {/* On a phone the date column goes, so the description gets the width; the date leads the meta line instead. */}
          <span className={cn("block truncate text-faint", T12)}>
            <span className="tabular-nums sm:hidden">{formatDateTR(tx.occurred_on)}{meta.length > 0 && " · "}</span>
            {meta.join(" · ")}
          </span>
        </span>
        {tx.status !== "posted" && <TransactionStatusChip status={tx.status} />}
        <span className="shrink-0 text-right text-sm font-medium">
          <Money
            minor={signed}
            currency={tx.currency}
            tone={tx.direction === "transfer" ? "plain" : "auto"}
            className={tx.status === "void" ? "opacity-50" : undefined}
          />
          {tx.currency !== "TRY" && (
            <span className={cn("block text-faint", T12)}>
              <Money
                minor={tx.amount_try_minor === null ? null : tx.direction === "out" ? -tx.amount_try_minor : tx.amount_try_minor}
                currency="TRY"
              />
            </span>
          )}
        </span>
        <ChevronRight className="size-4 shrink-0 text-faint max-md:hidden" aria-hidden />
        <LinkPending />
      </Link>
    </li>
  );
}
