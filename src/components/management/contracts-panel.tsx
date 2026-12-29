import Link from "next/link";
import { LinkPending } from "@/components/shell/route-progress";
import { ChevronRight, FileText, ScrollText } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/utils";
import type { Contract, ContractStatus } from "@/lib/types";

const CONTRACT_TONE: Record<ContractStatus, BadgeTone> = {
  draft: "faint",
  active: "green",
  expired: "amber",
  terminated: "danger",
};

export function ContractsPanel({ contracts }: { contracts: Contract[] }) {
  return (
    <div className="rounded-lg border border-line bg-surface">
      {contracts.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title="No contracts yet"
          hint="Track every agreement with its dates, status, and the signed PDF."
        />
      ) : (
        <ul className="divide-y divide-line">
          {contracts.map((contract) => (
            <li key={contract.id}>
              <Link
                href={`/finance/contracts/${contract.id}`}
                className="chrome pressable flex items-center gap-4 px-4 py-3 transition-colors duration-150 hover:bg-raised/60 active:bg-raised/60"
              >
                {/* No wrap: a long title wraps inside its own column and the
                    status pill stays put at the end of the row, so a phone
                    gets a fixed two-line cell instead of a stray pill line. */}
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium text-ink">
                    <span className="min-w-0 break-words">{contract.title}</span>
                    {contract.file_path && (
                      <FileText className="size-3.5 shrink-0 text-faint" aria-hidden />
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-faint">
                    {contract.client}
                    {contract.starts_on &&
                      ` · ${formatDate(contract.starts_on)}${contract.ends_on ? ` → ${formatDate(contract.ends_on)}` : ""}`}
                  </p>
                </div>
                <Badge tone={CONTRACT_TONE[contract.status]}>{contract.status}</Badge>
                {/* Phone: the row opens the contract, and says so. */}
                <ChevronRight
                  aria-hidden
                  className="-ms-2 size-4 shrink-0 text-faint md:hidden rtl:-scale-x-100"
                />
                <LinkPending />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
