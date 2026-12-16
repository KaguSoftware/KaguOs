import { Money, StatusChip } from "@/components/finance/shell";
import { formatBp } from "@/lib/fin/format";
import type { ProjectStatus } from "@/lib/fin/types";
import { RowLink } from "./ui";

function MarginCell({ minor, bp }: { minor: number; bp: number | null }) {
  return (
    <span className="tabular-nums">
      <Money minor={minor} currency="TRY" tone="auto" />
      <span className="ml-1.5 text-[calc(12px*var(--text-scale,1))] text-faint">{bp === null ? "" : formatBp(bp)}</span>
    </span>
  );
}

export type ClientRow = {
  id: string;
  name: string;
  archived: boolean;
  projectCount: number;
  contractTryMinor: number;
  invoicedTryMinor: number;
  paidTryMinor: number;
  outstandingTryMinor: number;
  directCostTryMinor: number;
  marginTryMinor: number;
  marginBp: number | null;
};

const CLIENT_GRID = "md:grid md:grid-cols-[1.4fr_repeat(6,1fr)] md:items-center md:gap-3";

/** Per-client rollup, all TRY. Contract value converts each project at the latest TCMB rate (an estimate). */
export function ClientsTable({ rows }: { rows: ClientRow[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className={`${CLIENT_GRID} hidden border-b border-line px-4 py-2 text-[calc(12px*var(--text-scale,1))] font-medium text-faint`}>
        <span>Client</span>
        <span className="text-right">Contract</span>
        <span className="text-right">Invoiced</span>
        <span className="text-right">Paid</span>
        <span className="text-right">Outstanding</span>
        <span className="text-right">Direct costs</span>
        <span className="text-right">Margin</span>
      </div>
      {rows.map((r) => (
        <RowLink key={r.id} href={`/finance/clients/${r.id}`} className={CLIENT_GRID}>
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">
              {r.name}
              {r.archived && <span className="ml-2 text-xs font-normal text-faint">Archived</span>}
            </p>
            <p className="text-[calc(12px*var(--text-scale,1))] text-faint">
              {r.projectCount} project{r.projectCount === 1 ? "" : "s"}
            </p>
          </div>
          <Cell label="Contract" className="max-md:hidden"><Money minor={r.contractTryMinor} currency="TRY" /></Cell>
          <Cell label="Invoiced"><Money minor={r.invoicedTryMinor} currency="TRY" /></Cell>
          <Cell label="Paid"><Money minor={r.paidTryMinor} currency="TRY" /></Cell>
          <Cell label="Outstanding"><Money minor={r.outstandingTryMinor} currency="TRY" /></Cell>
          <Cell label="Direct costs"><Money minor={r.directCostTryMinor} currency="TRY" /></Cell>
          <Cell label="Margin"><MarginCell minor={r.marginTryMinor} bp={r.marginBp} /></Cell>
        </RowLink>
      ))}
    </div>
  );
}

/** A figure that is a plain right-aligned cell on desktop and a "label  value" line on a phone. */
function Cell({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <p className={`flex items-baseline justify-between gap-3 text-sm md:justify-end ${className ?? ""}`}>
      <span className="text-[calc(12px*var(--text-scale,1))] text-faint md:hidden">{label}</span>
      <span className="text-right">{children}</span>
    </p>
  );
}

export type ProjectRow = {
  id: string;
  name: string;
  client: string | null;
  status: ProjectStatus;
  archived: boolean;
  currency: string;
  contractMinor: number | null;
  invoicedMinor: number;
  paidMinor: number;
  outstandingMinor: number;
  directCostTryMinor: number;
  marginTryMinor: number;
  marginBp: number | null;
  hours: number | null;
  effectiveHourlyTryMinor: number | null;
};

const PROJECT_GRID = "md:grid md:grid-cols-[1.5fr_repeat(7,1fr)] md:items-center md:gap-3";

const STATUS_TONE = { active: "green", paused: "amber", done: "neutral", cancelled: "faint" } as const;

export function ProjectsTable({ rows }: { rows: ProjectRow[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className={`${PROJECT_GRID} hidden border-b border-line px-4 py-2 text-[calc(12px*var(--text-scale,1))] font-medium text-faint`}>
        <span>Project</span>
        <span className="text-right">Contract</span>
        <span className="text-right">Invoiced</span>
        <span className="text-right">Paid</span>
        <span className="text-right">Outstanding</span>
        <span className="text-right">Direct costs</span>
        <span className="text-right">Margin</span>
        <span className="text-right">Per hour</span>
      </div>
      {rows.map((r) => (
        <RowLink key={r.id} href={`/finance/projects/${r.id}`} className={PROJECT_GRID}>
          <div className="min-w-0">
            <p className="flex items-center gap-2 font-medium text-ink">
              <span className="truncate">{r.name}</span>
              <StatusChip tone={STATUS_TONE[r.status]}>{r.status}</StatusChip>
            </p>
            <p className="truncate text-[calc(12px*var(--text-scale,1))] text-faint">{r.client ?? "No client"}</p>
          </div>
          <Cell label="Contract" className="max-md:hidden">
            {r.contractMinor === null ? <span className="text-faint">-</span> : <Money minor={r.contractMinor} currency={r.currency} />}
          </Cell>
          <Cell label="Invoiced"><Money minor={r.invoicedMinor} currency={r.currency} /></Cell>
          <Cell label="Paid"><Money minor={r.paidMinor} currency={r.currency} /></Cell>
          <Cell label="Outstanding"><Money minor={r.outstandingMinor} currency={r.currency} /></Cell>
          <Cell label="Direct costs (TRY)"><Money minor={r.directCostTryMinor} currency="TRY" /></Cell>
          <Cell label="Margin (TRY)"><MarginCell minor={r.marginTryMinor} bp={r.marginBp} /></Cell>
          <Cell label="Effective hourly">
            {r.effectiveHourlyTryMinor === null ? (
              <span className="text-faint">{r.hours ? "-" : "No hours"}</span>
            ) : (
              <span className="tabular-nums">
                <Money minor={r.effectiveHourlyTryMinor} currency="TRY" />
                <span className="text-faint">/h</span>
              </span>
            )}
          </Cell>
        </RowLink>
      ))}
    </div>
  );
}
