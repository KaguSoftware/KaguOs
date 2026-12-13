import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ChevronRight, Plus } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import { FinanceHeaderActions } from "@/components/management/header-actions";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BadgeSkeleton,
  FormScreenSkeleton,
  FormSkeleton,
  PanelSkeleton,
  ScreenHeaderSkeleton,
  ScreenSkeleton,
  SegmentedSkeleton,
  SkeletonBlock,
  SkeletonLine,
  TabStripSkeleton,
  skeletonWidth,
} from "@/components/ui/skeletons";
import { useIsTouch } from "@/lib/use-touch";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";

/*
 * /management: one TabbedPanels page (Finance | Contracts) at
 * /management/finance, its create and edit forms, and a contract's page.
 * /management and /management/contracts only redirect into the tabbed page,
 * so they draw it too. Each shape mirrors the page named beside it; keep them
 * in step when the page's structure changes.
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

/** The phone list cell of a ledger row: two lines, chevron, then the ⋯. */
function LedgerCell({ i }: { i: number }) {
  return (
    <div aria-hidden className="flex items-center gap-1">
      <span className="flex min-h-11 min-w-0 flex-1 items-center gap-2 py-2.5 ps-4">
        <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
          <span className="flex items-center justify-between gap-3">
            <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
            <SkeletonLine className="shrink-0 justify-end font-mono text-sm" width="w-16" />
          </span>
          <SkeletonLine className="text-xs" width="w-24" />
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-faint rtl:-scale-x-100" />
      </span>
      {/* MoreButton's box. */}
      <span className="size-8 shrink-0 touch:size-11" />
    </div>
  );
}

/** ExportButton: a small ghost button. */
const ExportBar = () => <SkeletonBlock className="h-7 w-[4.5rem] shrink-0 touch:h-9" />;

// ---------------------------------------------------------------------------
// Finance tab (components/management/panels.tsx FinancePanel)
// ---------------------------------------------------------------------------

const PRESETS = ["This month", "Last 30 days", "This quarter", "Year to date", "Custom range"];
const PRESETS_SHORT = ["Month", "30 days", "Quarter", "YTD", "Custom"];

/** DatePicker's trigger. */
function DateBox() {
  return (
    <span className="w-full sm:w-36">
      <span className="block h-9 w-full animate-pulse rounded-md border border-line bg-raised touch:h-11" />
    </span>
  );
}

/** components/management/finance-range.tsx RangeSummary, on its default month. */
function RangeSummarySkeleton() {
  // Segmented shows the long labels on touch, the short ones otherwise.
  const touch = useIsTouch();
  return (
    <div aria-hidden className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <SegmentedSkeleton options={touch ? PRESETS : PRESETS_SHORT} size="sm" />
          <div className={cn("flex flex-wrap items-center gap-2 text-faint", T12)}>
            <DateBox />
            <span>to</span>
            <DateBox />
          </div>
        </div>
        <span className={cn("text-faint", T12)}>TL equivalent, settled only</span>
      </div>

      <SkeletonLine className={T13} width="w-52" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <FigureTile label="Total net, all time" valueWidth="w-28" compact className="col-span-2 lg:col-span-1">
          <SkeletonLine className="mt-0.5 text-xs" width="w-56" />
          <SkeletonLine className="text-xs max-lg:hidden" width="w-20" />
        </FigureTile>
        <FigureTile label="In" valueWidth="w-28" compact />
        <FigureTile label="Out" valueWidth="w-28" compact />
        <FigureTile label="Net" valueWidth="w-28" compact>
          <SkeletonLine className="mt-0.5 text-xs max-md:hidden" width="w-36" />
        </FigureTile>
        {/* Its sub-line is the longest: three lines in a phone's half-width
            tile, two from md. */}
        <FigureTile label="Recurring billed" valueWidth="w-28" compact>
          <SkeletonLine className="mt-0.5 text-xs" width="w-full" />
          <SkeletonLine className="text-xs" width="w-28" />
          <SkeletonLine className="text-xs md:hidden" width="w-16" />
        </FigureTile>
      </div>

      <div className="grid gap-2 rounded-lg border border-line bg-surface p-4 max-md:hidden">
        {["In", "Out"].map((label) => (
          <div key={label} className="flex items-center gap-2">
            <span className={cn("w-10 shrink-0 text-muted md:w-20", T12)}>{label}</span>
            <span className="h-2 min-w-0 flex-1 rounded-full bg-line/50" />
            <SkeletonLine className={cn("w-28 shrink-0 justify-end font-mono", T12)} width="w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** components/management/fx-editor.tsx */
function FxEditorSkeleton() {
  return (
    <div aria-hidden className="space-y-3 p-4">
      {["USD", "EUR"].map((currency) => (
        <div key={currency} className="flex flex-wrap items-center gap-2">
          <span className="w-16 font-mono text-sm text-muted">1 {currency} =</span>
          <span className="block h-9 w-36 animate-pulse rounded-md border border-line bg-raised touch:h-11" />
          <SkeletonBlock className="h-7 w-14 touch:h-9" />
        </div>
      ))}
      <p className="text-xs text-faint">
        Entered by hand and stored until changed. All TL totals use these. Last change:{" "}
        <SkeletonBlock className="inline-block h-[0.7em] w-16 align-middle" />
      </p>
    </div>
  );
}

/**
 * RecurringBreakdown reserves its height from its row count
 * (finance-charts-lazy.tsx: max(120, rows * 34 + 24) + 41 for the totals
 * footer). The count isn't known here; four rows is a typical ledger.
 */
const BREAKDOWN_H = Math.max(120, 4 * 34 + 24) + 41;

/** RecurringRow (finance-rows.tsx): a single line from md, a cell below. */
function RecurringRowSkeleton({ i }: { i: number }) {
  return (
    <li className="px-4 py-3 max-md:p-0 max-md:pe-2">
      <div className="hidden items-center gap-x-4 md:flex">
        <div className="min-w-0 flex-1">
          <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
          <SkeletonLine className="mt-0.5 text-xs" width="w-56" />
        </div>
        <SkeletonLine className="font-mono text-sm" width="w-20" />
        <SkeletonLine className="w-24 justify-end text-xs" width="w-16" />
        <SkeletonLine className="w-28 justify-end text-xs" width="w-20" />
        <BadgeSkeleton width="w-10" />
        {/* Edit and delete, 28px each. */}
        <span className="h-7 w-16" />
      </div>
      <div className="md:hidden">
        <LedgerCell i={i} />
      </div>
    </li>
  );
}

const TX_COLUMNS = ["Date", "Type", "Amount", "Status", "Client", "Notes"];

function TransactionsSkeleton() {
  const rows = Array.from({ length: 6 }, (_, i) => i);
  return (
    <div aria-hidden>
      {/* md+: the table. */}
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-line text-start">
              {TX_COLUMNS.map((column) => (
                <th
                  key={column}
                  className={cn("px-4 py-2.5 text-xs font-medium text-faint", column === "Amount" && "text-end")}
                >
                  {column}
                </th>
              ))}
              <th className="px-4 py-2.5" />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((i) => (
              <tr key={i}>
                <td className="px-4 py-2.5">
                  <SkeletonLine className="font-mono text-xs" width="w-20" />
                </td>
                <td className="px-4 py-2.5">
                  <BadgeSkeleton width="w-6" />
                </td>
                <td className="px-4 py-2.5">
                  <SkeletonLine className="justify-end font-mono text-sm" width="w-20" />
                </td>
                <td className="px-4 py-2.5">
                  <BadgeSkeleton width="w-8" />
                </td>
                <td className="px-4 py-2.5">
                  <SkeletonLine className="text-sm" width={i % 2 ? "w-20" : "w-28"} />
                </td>
                <td className="px-4 py-2.5">
                  <SkeletonLine className={T13} width={skeletonWidth(i)} />
                </td>
                <td className="px-4 py-2.5">
                  {/* Mark paid, edit, delete: 28px tall. */}
                  <span className="ms-auto block h-7 w-36" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((i) => (
          <li key={i} className="pe-2">
            <LedgerCell i={i} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function FinanceBody() {
  return (
    // Same grid and `order` as the page: on a phone Transactions comes right
    // after the range block.
    <div className="grid gap-6">
      <RangeSummarySkeleton />

      <PanelSkeleton title="Cash flow" className="max-md:order-2">
        <CashflowChartSkeleton />
      </PanelSkeleton>

      <div className="grid gap-6 max-md:order-2 lg:grid-cols-2">
        <PanelSkeleton title="Exchange rates">
          <FxEditorSkeleton />
        </PanelSkeleton>
        <PanelSkeleton title="Recurring, monthly TL">
          <div aria-hidden className="px-4 py-3" style={{ minHeight: BREAKDOWN_H }}>
            <Skeleton style={{ height: BREAKDOWN_H - 24 }} />
          </div>
        </PanelSkeleton>
      </div>

      <section aria-hidden className="min-w-0 rounded-lg border border-line bg-surface max-md:order-2">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div className="flex min-w-0 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-3">
            <h2 className="min-w-0 text-sm font-semibold text-ink">Recurring items</h2>
            {/* The monthly totals: under the title on a phone. */}
            <SkeletonLine className={cn("md:hidden", T13)} width="w-44" />
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <SkeletonLine className={cn("font-mono max-md:hidden", T12)} width="w-44" />
            <ExportBar />
          </div>
        </header>
        <ul className="divide-y divide-line">
          {[0, 1, 2].map((i) => (
            <RecurringRowSkeleton key={i} i={i} />
          ))}
        </ul>
      </section>

      <section aria-hidden className="min-w-0 rounded-lg border border-line bg-surface max-md:order-1">
        <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <h2 className="min-w-0 text-sm font-semibold text-ink">Transactions</h2>
          <ExportBar />
        </header>
        <TransactionsSkeleton />
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Contracts tab (panels.tsx ContractsPanel)
// ---------------------------------------------------------------------------

function ContractsBody() {
  return (
    <div aria-hidden className="rounded-lg border border-line bg-surface">
      <ul className="divide-y divide-line">
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i} className="flex items-center gap-4 px-4 py-3">
            <div className="min-w-0 flex-1">
              <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
              <SkeletonLine className="mt-0.5 text-xs" width="w-48" />
            </div>
            <BadgeSkeleton width="w-10" />
            <ChevronRight aria-hidden className="-ms-2 size-4 shrink-0 text-faint md:hidden rtl:-scale-x-100" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** app/(app)/management/finance/page.tsx: TabbedPanels, Finance | Contracts. */
function ManagementSkeleton({ tab }: { tab: number }) {
  return (
    <ScreenSkeleton
      title="Kagu Management"
      phoneTitle="Management"
      description="The company ledger, everything in TL."
      actions={
        tab === 1 ? (
          <NavAction href="/management/contracts/new" label="New contract" icon={<Plus />} />
        ) : (
          <FinanceHeaderActions />
        )
      }
    >
      <TabStripSkeleton tabs={["Finance", "Contracts"]} active={tab} />
      {tab === 1 ? <ContractsBody /> : <FinanceBody />}
    </ScreenSkeleton>
  );
}

// ---------------------------------------------------------------------------
// A contract (app/(app)/management/contracts/[id]/page.tsx)
// ---------------------------------------------------------------------------

const CONTRACTS = "/management/finance?tab=contracts";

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

// ---------------------------------------------------------------------------
// Create and edit forms (CreatePage)
// ---------------------------------------------------------------------------

/** finance-forms.tsx NewTransactionForm */
const TRANSACTION_FIELDS: FieldRow[] = [
  { cols: 2, fields: [{ label: "Direction" }, { label: "Date", hint: "Empty = today." }] },
  { cols: 2, fields: [{ label: "Amount" }, { label: "Currency" }] },
  {
    cols: 2,
    fields: [{ label: "Status", hint: "Pending stays out of totals until paid." }, { label: "Project" }],
  },
  { label: "Client" },
  { label: "Notes", kind: "textarea", rows: 3 },
];

/** finance-forms.tsx NewRecurringForm */
const RECURRING_FIELDS: FieldRow[] = [
  { cols: 2, fields: [{ label: "Name" }, { label: "Direction" }] },
  { cols: 3, fields: [{ label: "Amount" }, { label: "Currency" }, { label: "Billing" }] },
  {
    cols: 2,
    fields: [
      { label: "Started", hint: "Empty = today." },
      { label: "Bills on", hint: "Which day the money actually moves." },
    ],
  },
  { label: "Counterparty", hint: "Vendor or client." },
  { label: "Notes", kind: "textarea", rows: 3 },
];

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/");

export const managementRoutes: RouteShape[] = [
  {
    match: (p) => p === "/management/finance/new-transaction",
    render: () => (
      <CreateScreenSkeleton
        title="New transaction"
        hint="A one-time payment, in or out."
        rows={TRANSACTION_FIELDS}
      />
    ),
  },
  {
    match: (p) => p === "/management/finance/new-recurring",
    render: () => (
      <CreateScreenSkeleton
        title="New recurring item"
        hint="A subscription you pay or a retainer that comes in, monthly or yearly."
        rows={RECURRING_FIELDS}
      />
    ),
  },
  {
    match: under("/management/finance/transactions"),
    render: () => <CreateScreenSkeleton title="Edit transaction" rows={TRANSACTION_FIELDS} />,
  },
  {
    match: under("/management/finance/recurring"),
    render: () => <CreateScreenSkeleton title="Edit recurring item" rows={RECURRING_FIELDS} />,
  },
  {
    match: (p) => p === "/management/contracts/new",
    render: () => (
      <CreateScreenSkeleton
        title="New contract"
        hint="You'll attach the PDF on the contract page after creating it."
        rows={CONTRACT_FIELDS}
      />
    ),
  },
  // /management/contracts itself redirects to the Contracts tab.
  {
    match: (p) => p === "/management/contracts",
    render: () => <ManagementSkeleton tab={1} />,
  },
  { match: under("/management/contracts"), render: () => <ContractSkeleton /> },
  // /management redirects to /management/finance.
  {
    match: under("/management"),
    render: () => byQueryTab(["finance", "contracts"], (tab) => <ManagementSkeleton tab={tab} />),
  },
];
