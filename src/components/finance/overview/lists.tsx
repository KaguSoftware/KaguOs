import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, BellRing } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Money } from "@/components/finance/shell";
import { formatDateTR } from "@/lib/fin/format";
import type { Overview } from "@/lib/fin/overview";

const T12 = "text-[calc(12px*var(--text-scale,1))]";

const KIND_LABEL: Record<Overview["next30"][number]["kind"], string> = {
  invoice: "Invoice",
  recurring: "Recurring",
  pending: "Awaiting confirmation",
};

export function Next30Panel({ items }: { items: Overview["next30"] }) {
  return (
    <Panel>
      <PanelHeader title="Next 30 days" summary="Expected money in and out" />
      {items.length === 0 ? (
        <EmptyState
          icon={ArrowUpRight}
          title="Nothing expected"
          hint="Recurring items and open invoices due in the next 30 days show up here."
        />
      ) : (
        <ul className="divide-y divide-line">
          {items.slice(0, 12).map((item, i) => (
            <li key={`${item.date}-${item.label}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
              <span
                className={`grid size-7 shrink-0 place-items-center rounded-full border ${
                  item.direction === "in" ? "border-primary/25 text-primary-dim" : "border-danger/30 text-danger"
                }`}
                aria-hidden
              >
                {item.direction === "in" ? <ArrowDownLeft className="size-3.5" /> : <ArrowUpRight className="size-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{item.label}</p>
                <p className={`tabular-nums text-faint ${T12}`}>
                  {formatDateTR(item.date)} · {KIND_LABEL[item.kind]}
                </p>
              </div>
              <div className="text-right text-sm">
                <Money
                  minor={item.direction === "in" ? item.amountMinor : -item.amountMinor}
                  currency={item.currency}
                  tone="auto"
                />
                {item.currency !== "TRY" && (
                  <p className={`text-faint ${T12}`}>
                    <Money minor={item.amountTryMinor} currency="TRY" />
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function AccountsPanel({ accounts }: { accounts: Overview["accounts"] }) {
  return (
    <Panel>
      <PanelHeader
        title="Accounts"
        action={
          <Link href="/finance/settings/accounts" className={`text-muted hover:text-ink ${T12}`}>
            Manage
          </Link>
        }
      />
      {accounts.length === 0 ? (
        <EmptyState icon={ArrowDownLeft} title="No accounts yet" hint="Add a bank account or cash box in Settings." />
      ) : (
        <ul className="divide-y divide-line">
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink">{a.name}</p>
                <p className={`text-faint ${T12}`}>{a.currency}</p>
              </div>
              <div className="text-right text-sm">
                <Money minor={a.balanceMinor} currency={a.currency} />
                {a.currency !== "TRY" && (
                  <p className={`text-faint ${T12}`}>
                    <Money minor={a.balanceTryMinor} currency="TRY" />
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function RemindersPanel({ reminders }: { reminders: Overview["reminders"] }) {
  if (reminders.length === 0) return null;
  return (
    <Panel>
      <PanelHeader title="Reminders" summary="Reminders only, nothing is filed for you" />
      <ul className="divide-y divide-line">
        {reminders.map((r) => (
          <li key={r.key} className="flex items-center gap-3 px-4 py-2.5">
            <BellRing className="size-4 shrink-0 text-faint" aria-hidden />
            <p className="min-w-0 flex-1 truncate text-sm text-ink">{r.label}</p>
            <span className="text-sm tabular-nums text-muted">{formatDateTR(r.due)}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
