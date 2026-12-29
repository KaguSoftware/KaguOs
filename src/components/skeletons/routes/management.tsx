import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FormScreenSkeleton,
  FormSkeleton,
  PanelSkeleton,
  ScreenHeaderSkeleton,
  SkeletonBlock,
  SkeletonLine,
} from "@/components/ui/skeletons";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";

/*
 * Contracts (/finance/contracts). Each shape mirrors the page named beside it;
 * keep them in step when the page's structure changes.
 *
 * The first few helpers are exported: the Business registries (marketing.tsx,
 * comms.tsx) share them, since the kit has no field row with a fixed hint, no
 * multi-row textarea and no chart placeholder.
 */

// ---------------------------------------------------------------------------
// Shared with marketing.tsx and comms.tsx
// ---------------------------------------------------------------------------

export const T11 = "text-[calc(11px*var(--text-scale,1))]";
export const T12 = "text-[calc(12px*var(--text-scale,1))]";
export const T13 = "text-[calc(13px*var(--text-scale,1))]";

export type FieldShape = {
  /** The Field's label, copied from the form. */
  label: string;
  /** "textarea" with `rows` as the real Textarea; anything else is a 36px
      control (Input, Dropdown, DatePicker, NumberInput all share it). */
  kind?: "input" | "textarea";
  rows?: number;
  /** The Field's hint, copied from the form (fixed words, so text). */
  hint?: string;
};

/** A field on its own line, or a `grid gap-4 sm:grid-cols-N` row of them. */
export type FieldRow = FieldShape | { cols: 2 | 3; gap?: "gap-3" | "gap-4"; fields: FieldShape[] };

const SM_COLS = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-3" } as const;

/**
 * Field (components/ui/field.tsx) around Input's or Textarea's box. A
 * Textarea is `rows` lines of leading-relaxed text plus py-2 and its border,
 * at its font size (14px, 16px on touch), never under its min-height.
 */
function FieldBox({ label, kind = "input", rows = 3, hint }: FieldShape) {
  return (
    <div className="space-y-1.5">
      <span className={cn("block font-medium text-muted", T13)}>{label}</span>
      {kind === "textarea" ? (
        // Inline-block like the real <textarea>, so the line box leaves the
        // same few px under it.
        <span className="block">
          <span
            className="inline-block min-h-20 w-full animate-pulse rounded-md border border-line bg-raised align-baseline text-sm touch:min-h-24 touch:text-base"
            style={{ height: `calc(${rows * 1.625}em + 1rem + 2px)` }}
          />
        </span>
      ) : (
        <span className="block h-9 w-full animate-pulse rounded-md border border-line bg-raised touch:h-11" />
      )}
      {hint && <p className={cn("text-faint", T13)}>{hint}</p>}
    </div>
  );
}

function FieldRowBox({ row }: { row: FieldRow }) {
  if ("fields" in row) {
    return (
      <div className={cn("grid", row.gap ?? "gap-4", SM_COLS[row.cols])}>
        {row.fields.map((field) => (
          <FieldBox key={field.label} {...field} />
        ))}
      </div>
    );
  }
  return <FieldBox {...row} />;
}

/** Field rows, 20px apart by default: a form's body without its submit row. */
export function FieldRowsSkeleton({
  rows,
  className = "space-y-5",
}: {
  rows: FieldRow[];
  className?: string;
}) {
  return (
    <div aria-hidden className={className}>
      {rows.map((row, i) => (
        <FieldRowBox key={i} row={row} />
      ))}
    </div>
  );
}

/**
 * A create screen whose form is laid out in rows (CreatePage + CreateForm):
 * the rows, then CreateForm's submit row, pinned on a phone.
 */
export function CreateScreenSkeleton({
  title,
  hint,
  wide,
  rows,
}: {
  title: string;
  hint?: string;
  wide?: boolean;
  rows: FieldRow[];
}) {
  return (
    <FormScreenSkeleton title={title} hint={hint} wide={wide}>
      <div aria-hidden className="space-y-5">
        {rows.map((row, i) => (
          <FieldRowBox key={i} row={row} />
        ))}
        <FormSkeleton fields={0} pinned />
      </div>
    </FormScreenSkeleton>
  );
}

/**
 * CashflowChart's own loading placeholder (finance-charts-lazy.tsx: the
 * legend row plus the h-64 plot, px-4 pb-2 pt-3), drawn the same, so the
 * route skeleton hands over to the chart's placeholder without a jump.
 */
export function CashflowChartSkeleton() {
  return (
    <div aria-hidden className="px-4 pb-2 pt-3">
      <Skeleton className="h-[calc(18px+16rem)]" />
    </div>
  );
}

function TabFromQuery({
  keys,
  render,
}: {
  keys: readonly string[];
  render: (tab: number) => ReactNode;
}) {
  const tab = useSearchParams().get("tab") ?? "";
  return render(Math.max(0, keys.indexOf(tab)));
}

/**
 * For a TabbedPanels page: draw the tab its `?tab=` opens on (the contract
 * page's back link opens Contracts, a logged expense opens Budget). The
 * search params are the destination's during a navigation, like the
 * pathname. The Suspense keeps a static prerender, where useSearchParams
 * can't be read, on the default tab.
 */
export function byQueryTab(keys: readonly string[], render: (tab: number) => ReactNode) {
  return (
    <Suspense fallback={render(0)}>
      <TabFromQuery keys={keys} render={render} />
    </Suspense>
  );
}

/** A tile of the finance range block and the marketing overview. */
export function FigureTile({
  label,
  valueWidth = "w-24",
  compact = false,
  className,
  children,
}: {
  label: string;
  valueWidth?: string;
  /** The finance tiles: p-3 and an 18px figure on a phone. */
  compact?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      aria-hidden
      className={cn("min-w-0 rounded-lg border border-line bg-surface p-4", compact && "max-md:p-3", className)}
    >
      <p className={cn("text-muted", T13)}>{label}</p>
      <SkeletonLine
        className={cn("mt-1 font-mono text-xl", compact && "max-md:text-lg")}
        width={valueWidth}
      />
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// A contract (app/(app)/finance/contracts/[id]/page.tsx)
// ---------------------------------------------------------------------------

const CONTRACTS = "/finance/contracts";

const CONTRACT_FIELDS: FieldRow[] = [
  { cols: 2, fields: [{ label: "Title" }, { label: "Client" }] },
  { cols: 3, fields: [{ label: "Starts" }, { label: "Ends" }, { label: "Status" }] },
  { label: "Notes", kind: "textarea", rows: 4 },
];

function ContractSkeleton() {
  return (
    <div aria-busy="true">
      <span role="status" className="sr-only">
        Loading
      </span>
      {/* Desktop's way back; the phone has the nav bar's chevron. */}
      <Link
        href={CONTRACTS}
        className={cn("mb-4 inline-flex items-center gap-1.5 text-muted hover:text-ink max-md:hidden", T13)}
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All contracts
      </Link>
      {/* Title and client are the contract's own. */}
      <ScreenHeaderSkeleton text back={CONTRACTS} description />

      <div className="grid max-w-3xl gap-6">
        <PanelSkeleton title="File">
          <div aria-hidden className="space-y-3 p-4">
            <SkeletonLine className="text-sm" width="w-48" />
            <div className="flex flex-wrap items-center gap-2">
              <SkeletonBlock className="h-9 w-56 touch:h-11" />
              <SkeletonBlock className="h-7 w-28 touch:h-9" />
            </div>
          </div>
        </PanelSkeleton>
        <PanelSkeleton title="Details">
          {/* EditContractForm: the same fields, 16px apart, a small submit. */}
          <div aria-hidden className="space-y-4 p-4">
            {CONTRACT_FIELDS.map((row, i) => (
              <FieldRowBox key={i} row={row} />
            ))}
            <SkeletonBlock className="h-7 w-28 touch:h-9" />
          </div>
        </PanelSkeleton>
        <div aria-hidden className="flex items-center gap-3">
          <SkeletonBlock className="h-7 w-32 touch:h-9" />
        </div>
      </div>
    </div>
  );
}

export const managementRoutes: RouteShape[] = [
  {
    match: (p) => p === "/finance/contracts/new",
    render: () => (
      <CreateScreenSkeleton
        title="New contract"
        hint="You'll attach the PDF on the contract page after creating it."
        rows={CONTRACT_FIELDS}
      />
    ),
  },
  {
    match: (p) => p.startsWith("/finance/contracts/"),
    render: () => <ContractSkeleton />,
  },
];
