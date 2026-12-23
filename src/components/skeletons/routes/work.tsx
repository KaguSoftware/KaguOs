import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  ArrowBigDown,
  ArrowBigUp,
  ArrowLeft,
  ChevronRight,
  Lightbulb,
  MessageSquare,
  MoreHorizontal,
  Plus,
  UserRound,
} from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import {
  BadgeSkeleton,
  FormScreenSkeleton,
  FormSkeleton,
  ListCellSkeleton,
  ListGroupSkeleton,
  PanelRowsSkeleton,
  PanelSkeleton,
  ScreenHeaderSkeleton,
  SegmentedSkeleton,
  SkeletonBlock,
  SkeletonLine,
  SkeletonLines,
  TabStripSkeleton,
  skeletonWidth,
  type ScreenSkeletonProps,
} from "@/components/ui/skeletons";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";

/*
 * Loading shapes for /work and everything under it, drawn by RouteSkeleton
 * (../route-skeleton.tsx) from any loading boundary, including the app-wide
 * one. Each mirrors its page (named beside it); keep them in step when the
 * page's structure changes.
 *
 * The first block below is a handful of helpers the kit doesn't have, shared
 * with the other Build registries (debug, testing, learn): a desktop "back"
 * link above a header, a form field with real label and hint copy, a textarea
 * of a given row count, a checkbox row, an inline bar.
 */

// ---------------------------------------------------------------------------
// Shared Build helpers
// ---------------------------------------------------------------------------

export const T13 = "text-[calc(13px*var(--text-scale,1))]";

/** A bar that sits inside running text (a date in a meta line). */
export function InlineBar({ width = "w-16" }: { width?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block h-[0.7em] animate-pulse rounded-md bg-raised align-middle", width)}
    />
  );
}

/** An Input / Dropdown / DatePicker / NumberInput box: 36px, 44px on touch. */
export const CONTROL = "block h-9 w-full animate-pulse rounded-md border border-line bg-raised touch:h-11";

/**
 * A Textarea of `rows` rows (default 2, which its min-height outgrows): same
 * type, line height, padding and border as the real one, so `lh` resolves to
 * the same line. Inline-block in a block, like FieldSkeleton's, for the same
 * baseline gap a <textarea> leaves.
 */
export function TextareaBox({ rows = 2, className }: { rows?: number; className?: string }) {
  return (
    <span className="block">
      <span
        aria-hidden
        className={cn(
          "inline-block min-h-20 w-full animate-pulse rounded-md border border-line bg-raised align-top text-sm leading-relaxed touch:min-h-24 touch:text-base",
          className
        )}
        style={{ height: `calc(${rows}lh + 1rem + 2px)` }}
      />
    </span>
  );
}

/**
 * Field (components/ui/field.tsx): the label and hint are the form's fixed
 * copy, so they're drawn as text (a long hint wraps exactly as the real one
 * does); `hint: true` is a bar, for a hint that carries data.
 */
export function FieldBlock({
  label,
  hint,
  rows,
  textarea,
}: {
  label: string;
  hint?: string | true;
  /** A textarea of this many rows. */
  rows?: number;
  /** A textarea with no `rows` (its min-height). */
  textarea?: boolean;
}) {
  return (
    <div aria-hidden className="space-y-1.5">
      <span className={cn("block font-medium text-muted", T13)}>{label}</span>
      {rows || textarea ? <TextareaBox rows={rows} /> : <span className={CONTROL} />}
      {hint &&
        (hint === true ? (
          <SkeletonLine className={T13} width="w-56" />
        ) : (
          <p className={cn("text-faint", T13)}>{hint}</p>
        ))}
    </div>
  );
}

/** The forms' `grid gap-4 sm:grid-cols-2` (or 3) pair of fields. */
export function FieldGrid({ cols = 2, children }: { cols?: 2 | 3; children?: React.ReactNode }) {
  return (
    <div className={cn("grid gap-4", cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>{children}</div>
  );
}

/** Checkbox (components/ui/checkbox.tsx, md): inline, like the real label. */
export function CheckboxRow({ label }: { label?: string }) {
  return (
    <span aria-hidden className="inline-flex items-center gap-2 text-sm text-muted touch:min-h-11">
      <SkeletonBlock className="size-[1.125rem] shrink-0 rounded-[5px]" />
      {label ?? <SkeletonLine className="text-sm" width="w-20" />}
    </span>
  );
}

/**
 * A CreateForm's body inside a CreatePage: fields 20px apart, then the
 * submit row, which pins to the bottom on a phone.
 */
export function CreateBody({ children }: { children?: React.ReactNode }) {
  return (
    <div className="space-y-5">
      {children}
      <FormSkeleton fields={0} pinned />
    </div>
  );
}

/**
 * The desktop-only link above a pushed screen's header ("All projects", or
 * the parent's name as a bar). On a phone the nav bar's chevron does its job.
 */
export function DesktopBack({ label }: { label?: string }) {
  return (
    <span
      aria-hidden
      className={cn("mb-4 inline-flex items-center gap-1.5 text-muted max-md:hidden", T13)}
    >
      <ArrowLeft className="size-3.5" aria-hidden />
      {label ?? <SkeletonLine width="w-28" />}
    </span>
  );
}

/**
 * ScreenSkeleton with the desktop back link above the header, the order the
 * pushed pages render them in.
 */
export function PushedScreen({
  backLabel,
  className,
  children,
  ...header
}: Omit<ScreenSkeletonProps, "label"> & {
  /** The desktop link's words; omit for a bar (the parent's name). */
  backLabel?: string;
}) {
  return (
    <div aria-busy="true" className={className}>
      <span role="status" className="sr-only">
        Loading
      </span>
      <DesktopBack label={backLabel} />
      <ScreenHeaderSkeleton {...header} />
      {children}
    </div>
  );
}

/** VoteControl (components/work/idea-bits.tsx): up, net score, down. */
function VoteSkeleton({ size = "md" }: { size?: "sm" | "md" }) {
  const cell = cn(
    "flex items-center justify-center text-faint",
    size === "sm" ? "size-7 touch:size-11" : "size-8 touch:size-11"
  );
  const icon = size === "sm" ? "size-4" : "size-[18px]";
  return (
    <span aria-hidden className="inline-flex flex-col items-center overflow-hidden rounded-md border border-line">
      <span className={cell}>
        <ArrowBigUp className={icon} />
      </span>
      <span
        className={cn(
          "flex w-full items-center justify-center border-y border-line font-mono",
          size === "sm" ? "py-0.5 text-[calc(11px*var(--text-scale,1))] touch:text-xs" : "py-1 text-xs"
        )}
      >
        <span className="flex h-[1lh] items-center">
          <span className="block h-[0.7em] w-3 animate-pulse rounded-sm bg-raised" />
        </span>
      </span>
      <span className={cell}>
        <ArrowBigDown className={icon} />
      </span>
    </span>
  );
}

/** The ⋯ MoreButton beside a phone row. */
function MoreButtonSkeleton() {
  return (
    <span aria-hidden className="grid size-8 shrink-0 place-items-center text-muted touch:size-11">
      <MoreHorizontal className="size-4 touch:size-5" />
    </span>
  );
}

const projectIdOf = (pathname: string) => pathname.split("/")[3] ?? "";

// ---------------------------------------------------------------------------
// /work (TabbedPanels: Projects | Ideas)
// ---------------------------------------------------------------------------

/** A ChipRow chip (work-filters.tsx): a status label and its count. */
function FilterChip({ label }: { label?: string }) {
  return (
    <span className="chrome inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line px-2.5 py-1 text-xs text-muted touch:h-9 touch:px-3.5 touch:text-[calc(13px*var(--text-scale,1))]">
      {label ?? (
        <span className="flex h-[1lh] items-center">
          <span className="block h-[0.7em] w-12 animate-pulse rounded-md bg-raised" />
        </span>
      )}
      <span className="font-mono text-[calc(11px*var(--text-scale,1))] tabular-nums text-faint touch:text-xs">
        <InlineBar width="w-2" />
      </span>
    </span>
  );
}

/**
 * FilterBar (work-filters.tsx): search (+ Filter on a phone, the four
 * dropdowns on desktop), then the status chips. The page shows it once the
 * tab has any rows, which is the normal case.
 */
function FilterBarSkeleton({ chips }: { chips: (string | undefined)[] }) {
  return (
    <div aria-hidden className="mb-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className={cn(CONTROL, "min-w-52 flex-1")} />
        <SkeletonBlock className="h-9 w-[5.5rem] touch:h-11 md:hidden" />
        <span className={cn(CONTROL, "max-md:hidden sm:w-44")} />
        <span className={cn(CONTROL, "max-md:hidden sm:w-40")} />
        <span className={cn(CONTROL, "max-md:hidden sm:w-40")} />
        <span className={cn(CONTROL, "max-md:hidden sm:w-32")} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 max-md:w-full max-md:flex-nowrap max-md:overflow-hidden max-md:py-1">
          {chips.map((label, i) => (
            <FilterChip key={i} label={label} />
          ))}
        </div>
      </div>
    </div>
  );
}

/** ProjectCell (components/work/panels.tsx): name + status, then meta. */
function ProjectCellSkeleton({ i }: { i: number }) {
  return (
    <li className="flex items-center pe-2">
      <div className="chrome flex min-h-11 w-full min-w-0 flex-1 items-center gap-3 px-4 py-3">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-start justify-between gap-3 text-[calc(16px*var(--text-scale,1))]">
            <SkeletonLine className="min-w-0" width={skeletonWidth(i)} />
            <span className="mt-px flex shrink-0">
              <BadgeSkeleton />
            </span>
          </span>
          <SkeletonLine className={T13} width="w-48" />
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-faint rtl:-scale-x-100" />
      </div>
      <MoreButtonSkeleton />
    </li>
  );
}

const PROJECT_COLUMNS = ["Project", "Client", "Status", "Deadline", "Links"];

function ProjectsBody() {
  return (
    <div className="space-y-1">
      <FilterBarSkeleton chips={["All", "planning", "active", "paused", "done"]} />
      <div aria-hidden className="rounded-lg border border-line bg-surface">
        <ul className="divide-y divide-line md:hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <ProjectCellSkeleton key={i} i={i} />
          ))}
        </ul>
        <div className="overflow-hidden max-md:hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-left">
                {PROJECT_COLUMNS.map((label) => (
                  <th key={label} className="px-4 py-2.5 text-xs font-medium text-faint">
                    {label}
                  </th>
                ))}
                <th className="px-4 py-2.5 text-right text-xs font-medium text-faint">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Array.from({ length: 6 }, (_, i) => (
                <tr key={i}>
                  <td className="px-4 py-3">
                    <SkeletonLine className="font-medium" width={skeletonWidth(i)} />
                    <SkeletonLine className="mt-0.5 text-xs" width="w-24" />
                  </td>
                  <td className="px-4 py-3">
                    <SkeletonLine width="w-20" />
                  </td>
                  <td className="px-4 py-3">
                    <BadgeSkeleton />
                  </td>
                  <td className="px-4 py-3">
                    <SkeletonLine className="font-mono text-xs" width="w-16" />
                  </td>
                  <td className="px-4 py-3">
                    <span className="flex gap-2">
                      <SkeletonBlock className="size-4" />
                      <SkeletonBlock className="size-4" />
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <SkeletonLine className="justify-end font-mono text-xs" width="w-16" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/**
 * An idea row (IdeasPanel in panels.tsx, ProjectIdeas in project-ideas.tsx):
 * the small vote control, the title, a meta line. `phoneBadge`: the company
 * list moves the status pill onto the meta line on a phone and keeps it at
 * the end of the row on desktop; a project's ideas have no status.
 */
function IdeaRowSkeleton({ i, phoneBadge }: { i: number; phoneBadge: boolean }) {
  return (
    <li className="relative flex items-center gap-4 px-4 py-3 max-md:gap-3">
      <div className="relative flex shrink-0">
        <VoteSkeleton size="sm" />
      </div>
      <div className="min-w-0 flex-1">
        <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
        <p className="mt-0.5 text-xs text-faint">
          {phoneBadge && (
            <span className="md:hidden">
              <span className="me-1.5 inline-flex align-middle">
                <BadgeSkeleton />
              </span>
            </span>
          )}
          <InlineBar width="w-28" />
        </p>
      </div>
      <span
        className={cn(
          "flex shrink-0 items-center gap-1 text-xs text-faint",
          phoneBadge && "max-md:hidden"
        )}
      >
        <MessageSquare className="size-3.5" aria-hidden />
        <InlineBar width="w-2" />
      </span>
      {phoneBadge && (
        <span className="flex max-md:hidden">
          <BadgeSkeleton />
        </span>
      )}
    </li>
  );
}

function IdeasBody() {
  return (
    <div className="space-y-1">
      <FilterBarSkeleton chips={["All", undefined]} />
      <div aria-hidden className="rounded-lg border border-line bg-surface">
        <ul className="divide-y divide-line">
          {Array.from({ length: 6 }, (_, i) => (
            <IdeaRowSkeleton key={i} i={i} phoneBadge />
          ))}
        </ul>
      </div>
    </div>
  );
}

/** app/(app)/work/page.tsx: TabbedPanels, the active tab from `?tab=`. */
function WorkIndex({ tab }: { tab: "projects" | "ideas" }) {
  const ideas = tab === "ideas";
  return (
    <div aria-busy="true">
      <span role="status" className="sr-only">
        Loading
      </span>
      <ScreenHeaderSkeleton
        title="Kagu Work"
        phoneTitle="Work"
        description="Projects and new ideas."
        actions={
          ideas ? (
            <NavAction href="/work/ideas/new" label="New idea" icon={<Plus />} />
          ) : (
            <NavAction href="/work/projects/new" label="New project" icon={<Plus />} />
          )
        }
      />
      <TabStripSkeleton tabs={["Projects", "Ideas"]} active={ideas ? 1 : 0} />
      {ideas ? <IdeasBody /> : <ProjectsBody />}
    </div>
  );
}

function WorkIndexFromQuery() {
  const tab = useSearchParams().get("tab") === "ideas" ? "ideas" : "projects";
  return <WorkIndex tab={tab} />;
}

/** The URL's `?tab=` picks the tab, as TabbedPanels does. */
function WorkIndexSkeleton() {
  return (
    <Suspense fallback={<WorkIndex tab="projects" />}>
      <WorkIndexFromQuery />
    </Suspense>
  );
}

// ---------------------------------------------------------------------------
// /work/projects/[id]
// ---------------------------------------------------------------------------

/** EditProjectForm (components/work/project-form.tsx), inside its panel. */
function ProjectDetailsForm() {
  return (
    <div className="space-y-4 p-4">
      <FieldGrid>
        <FieldBlock label="Name" />
        <FieldBlock label="Client" />
      </FieldGrid>
      <FieldGrid>
        <FieldBlock label="Sector" />
        <FieldBlock label="Type" />
      </FieldGrid>
      <FieldGrid>
        <FieldBlock label="Status" />
        <FieldBlock label="Deadline" hint="Optional. Target date for this project." />
      </FieldGrid>
      <FieldGrid>
        <FieldBlock label="Repo URL" />
        <FieldBlock label="Production URL" />
      </FieldGrid>
      <FieldBlock
        label="Client input pack"
        hint="The questions a client account assigned to this project is asked. General works for any business."
      />
      <FieldBlock label="Notes" rows={4} />
      <div className="flex items-center gap-3">
        <SkeletonBlock className="h-7 w-28 touch:h-9" />
      </div>
    </div>
  );
}

/** app/(app)/work/projects/[id]/page.tsx */
function ProjectSkeleton() {
  return (
    <PushedScreen
      backLabel="All projects"
      text
      back="/work"
      description
      actions={
        <>
          {/* Phone: ProjectPageMenu's ⋯. Desktop: the Ideas button. */}
          <span className="contents md:hidden">
            <NavAction label="Project actions" icon={<MoreHorizontal />} />
          </span>
          <div className="flex flex-wrap items-center gap-2 max-md:hidden">
            <SkeletonBlock className="h-9 w-24 touch:h-11" />
          </div>
        </>
      }
    >
      <ListGroupSkeleton className="mb-6 md:hidden">
        <ListCellSkeleton leading={<Lightbulb className="size-4" aria-hidden />} title="Ideas" />
      </ListGroupSkeleton>
      <div className="grid max-w-3xl gap-6">
        <PanelSkeleton title="Details">
          <ProjectDetailsForm />
        </PanelSkeleton>
        <PanelSkeleton title="Client view" action>
          <div className="px-4 py-3.5">
            <SkeletonLines lines={3} lineClassName={T13} />
          </div>
        </PanelSkeleton>
        <PanelSkeleton title="Credentials" action rows={2} />
        <PanelSkeleton title="Test accounts" action rows={2} />
        <div className="flex items-center gap-3">
          <SkeletonBlock className="h-7 w-28 touch:h-9" />
        </div>
      </div>
    </PushedScreen>
  );
}

// ---------------------------------------------------------------------------
// /work/projects/[id]/client
// ---------------------------------------------------------------------------

/**
 * One of the client view's editors (client-portal-editor.tsx,
 * payment-plan-editor.tsx): PanelHeader with its count (under the title on a
 * phone, beside Add on desktop) and the Add button.
 */
function ClientPanel({ title, rows = 2 }: { title: string; rows?: number }) {
  return (
    <section aria-hidden className="min-w-0 rounded-lg border border-line bg-surface">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex min-w-0 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-3">
          <h2 className="min-w-0 text-sm font-semibold text-ink">{title}</h2>
          <div className={cn("min-w-0 text-faint", T13)}>
            <span className="font-mono text-xs md:hidden">
              <InlineBar width="w-20" />
            </span>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-3">
          <span className="font-mono text-xs text-faint max-md:hidden">
            <InlineBar width="w-20" />
          </span>
          <SkeletonBlock className="h-7 w-16 touch:h-9" />
        </span>
      </header>
      <PanelRowsSkeleton rows={rows} />
    </section>
  );
}

/** Stat (components/portal/bits.tsx): mono label, the figure, a note. */
function ClientStat({ label, note }: { label: string; note?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-4">
      <p className="font-mono text-[calc(10px*var(--text-scale,1))] uppercase tracking-wider text-faint touch:text-xs">
        {label}
      </p>
      <div className="mt-2">
        <SkeletonLine className="font-mono text-[calc(22px*var(--text-scale,1))]" width="w-20" />
      </div>
      {note && <SkeletonLine className="mt-1.5 text-[calc(12px*var(--text-scale,1))]" width="w-32" />}
    </div>
  );
}

/** app/(app)/work/projects/[id]/client/page.tsx */
function ClientViewSkeleton({ id }: { id: string }) {
  return (
    <PushedScreen
      title="Client view"
      back={`/work/projects/${id}`}
      description="What this project's client sees in their portal: the plan, the things they can go and open, and the statement. Everything here is written for them, not for us."
    >
      <p className={cn("mb-6 flex flex-wrap items-center gap-1.5 text-faint", T13)}>
        <UserRound className="size-3.5" aria-hidden />
        <InlineBar width="w-40" />
      </p>
      <div aria-hidden className="mb-6 grid gap-3 sm:grid-cols-3">
        <ClientStat label="Build progress" note />
        <ClientStat label="Outstanding" />
        <ClientStat label="Paid to date" />
      </div>
      <div className="grid gap-6">
        <ClientPanel title="Phases the client sees" rows={3} />
        <ClientPanel title="Links the client can open" />
        <ClientPanel title="Payment plan" />
        <ClientPanel title="Invoices" />
      </div>
    </PushedScreen>
  );
}

// ---------------------------------------------------------------------------
// /work/projects/[id]/ideas
// ---------------------------------------------------------------------------

/** app/(app)/work/projects/[id]/ideas/page.tsx */
function ProjectIdeasSkeleton({ id }: { id: string }) {
  return (
    <PushedScreen
      title="Ideas"
      back={`/work/projects/${id}`}
      description
      actions={
        <NavAction href={`/work/projects/${id}/ideas/new`} label="New idea" icon={<Plus aria-hidden />} />
      }
    >
      <div className="max-w-3xl">
        <div className="space-y-3">
          <div aria-hidden className="rounded-lg border border-line bg-surface">
            <ul className="divide-y divide-line">
              {Array.from({ length: 4 }, (_, i) => (
                <IdeaRowSkeleton key={i} i={i} phoneBadge={false} />
              ))}
            </ul>
          </div>
        </div>
      </div>
    </PushedScreen>
  );
}

// ---------------------------------------------------------------------------
// /work/projects/[id]/intake
// ---------------------------------------------------------------------------

/** app/(app)/work/projects/[id]/intake/page.tsx */
function IntakeSkeleton({ id }: { id: string }) {
  return (
    <PushedScreen
      title="Input pack"
      back={`/work/projects/${id}`}
      description="What the client has told us about their business, in their own words."
      action={
        // The pack-language toggle and the sent / not-sent pill.
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedSkeleton options={3} size="sm" />
          <BadgeSkeleton width="w-20" />
        </div>
      }
    >
      <p className={cn("mb-6 flex flex-wrap items-center gap-1.5 text-faint", T13)}>
        <UserRound className="size-3.5" aria-hidden />
        <InlineBar width="w-40" />
      </p>
      <div className="mb-8">
        <PanelSkeleton title="Export for import">
          <div aria-hidden className="space-y-4 p-4">
            <SkeletonLines lines={3} className="max-w-[70ch]" lineClassName={T13} />
            <div className="flex flex-wrap gap-2">
              <SkeletonBlock className="h-7 w-36 touch:h-9" />
              <SkeletonBlock className="h-7 w-32 touch:h-9" />
            </div>
            <div className="rounded-md border border-line">
              <PanelRowsSkeleton rows={3} meta={false} trailing />
            </div>
          </div>
        </PanelSkeleton>
      </div>
      <div className="grid gap-6">
        <section aria-hidden className="min-w-0 rounded-lg border border-line bg-surface p-4 md:p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <SkeletonLine className="text-[calc(15px*var(--text-scale,1))]" width="w-40" />
            <SkeletonLine className="font-mono text-xs" width="w-8" />
          </div>
          <SkeletonBlock className="mt-3 h-1.5 w-full rounded-full" />
        </section>
      </div>
    </PushedScreen>
  );
}

// ---------------------------------------------------------------------------
// /work/ideas/[id]
// ---------------------------------------------------------------------------

/** app/(app)/work/ideas/[id]/page.tsx */
function IdeaSkeleton() {
  return (
    <PushedScreen
      backLabel="All ideas"
      text
      back="/work?tab=ideas"
      description
      action={
        <div className="flex flex-wrap items-center gap-2">
          <VoteSkeleton />
        </div>
      }
    >
      <div aria-hidden className="grid max-w-3xl gap-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <BadgeSkeleton />
          <SkeletonLine className={T13} width="w-24" />
        </div>
        <SkeletonLines lines={3} className="max-w-[70ch]" lineClassName="text-sm leading-relaxed" />
        <PanelSkeleton title>
          <div className="space-y-4 p-4">
            {[0, 1].map((i) => (
              <div key={i}>
                <SkeletonLine className="text-xs" width="w-28" />
                <SkeletonLine className="mt-1 text-sm" width={skeletonWidth(i + 2)} />
              </div>
            ))}
            <div className="flex items-start gap-2">
              <span className="block h-[calc(2lh+1rem+2px)] min-h-9 min-w-0 flex-1 animate-pulse touch:min-h-24 rounded-md border border-line bg-raised text-sm leading-relaxed touch:text-base" />
              <SkeletonBlock className="h-7 w-24 touch:h-9" />
            </div>
          </div>
        </PanelSkeleton>
      </div>
    </PushedScreen>
  );
}

// ---------------------------------------------------------------------------
// Create screens (CreatePage)
// ---------------------------------------------------------------------------

/** NewProjectForm (components/work/new-project-form.tsx). */
function NewProjectSkeleton() {
  return (
    <FormScreenSkeleton title="New project" hint="Everything is editable later. Start with what you know.">
      <CreateBody>
        <FieldBlock label="Name" />
        <FieldGrid>
          <FieldBlock label="Client" hint="Leave empty for internal work." />
          <FieldBlock label="Status" />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Sector" hint="The client's working sector." />
          <FieldBlock label="Type" hint="What kind of software this is." />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Repo URL" />
          <FieldBlock label="Production URL" />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Deadline" hint="Optional target date." />
        </FieldGrid>
        <FieldBlock label="Notes" rows={5} />
      </CreateBody>
    </FormScreenSkeleton>
  );
}

/** NewIdeaForm (components/work/new-idea-form.tsx), company or project. */
function NewIdeaSkeleton({ project }: { project: boolean }) {
  return (
    <FormScreenSkeleton
      title="New idea"
      hint={project ? true : "Teammates vote and discuss. The good ones get promoted to projects."}
    >
      <CreateBody>
        <FieldBlock label="Idea" />
        {!project && (
          <FieldGrid>
            <FieldBlock label="Sector" hint="Who it would serve." />
            <FieldBlock label="Type" hint="What kind of software it would be." />
          </FieldGrid>
        )}
        <FieldBlock
          label="Details"
          rows={7}
          hint={
            project
              ? "Why it's worth doing, and anything that helps the team judge it."
              : "Why it's worth doing, rough shape, anything that helps the discussion."
          }
        />
      </CreateBody>
    </FormScreenSkeleton>
  );
}

/** NewInvoiceForm (components/work/client-portal-forms.tsx), status Draft. */
function NewInvoiceSkeleton() {
  return (
    <FormScreenSkeleton title="New invoice" hint>
      <CreateBody>
        <FieldGrid>
          <FieldBlock label="Number" hint="Whatever it says on the document you sent." />
          <FieldBlock label="What it is for" />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Amount" />
          <FieldBlock label="Currency" />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Issued" hint="Empty = today." />
          <FieldBlock label="Due" hint="Optional. Drives the overdue flag." />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Status" hint="A draft is invisible to the client until you set it to Sent." />
        </FieldGrid>
        <FieldBlock
          label="Note"
          textarea
          hint="Shown to the client verbatim: a payment reference, or what a part-payment covered."
        />
      </CreateBody>
    </FormScreenSkeleton>
  );
}

/** NewProjectLinkForm (components/work/client-portal-forms.tsx). */
function NewLinkSkeleton() {
  return (
    <FormScreenSkeleton title="New link" hint>
      <CreateBody>
        <FieldBlock
          label="Name"
          hint="What the client sees: “Your booking app (test build)”, not “web-preview-3”."
        />
        <FieldBlock
          label="Address"
          hint="Paste it whole. Anything that isn't an http or https address is refused."
        />
        <FieldGrid>
          {/* The kind's hint changes with the kind: a bar. */}
          <FieldBlock label="Kind" hint />
          <FieldBlock
            label="Belongs to"
            hint="Which phase this is for. Leave it on the whole project for a site or a doc that isn't about one part."
          />
        </FieldGrid>
        <FieldBlock
          label="Detail"
          textarea
          hint="Optional, and usually the difference between a link that gets used and a message asking how. Read verbatim by the client."
        />
        <CheckboxRow label="Visible to the client straight away" />
      </CreateBody>
    </FormScreenSkeleton>
  );
}

/** NewMilestoneForm (components/work/client-portal-forms.tsx). */
function NewMilestoneSkeleton() {
  return (
    <FormScreenSkeleton title="New phase" hint>
      <CreateBody>
        <FieldBlock label="Title" hint="What the client sees in their timeline: “Menu and prices loaded”." />
        <FieldBlock
          label="Detail"
          textarea
          hint="Optional. Read verbatim by the client, so write it in their language."
        />
        <FieldGrid>
          {/* Its hint names how much is already allocated: a bar. */}
          <FieldBlock label="Weight" hint />
          <FieldBlock label="Completion" hint="How far through this phase alone. Usually 0 on a new one." />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Status" />
          <FieldBlock label="Target date" hint="Optional." />
        </FieldGrid>
        <CheckboxRow label="Visible to the client straight away" />
      </CreateBody>
    </FormScreenSkeleton>
  );
}

/** NewPaymentPlanForm (components/work/client-portal-forms.tsx), Instalments. */
function NewPaymentPlanSkeleton() {
  return (
    <FormScreenSkeleton title="New payment plan" hint wide>
      <CreateBody>
        <FieldBlock label="Name" hint="What the client sees: “Build fee, in three” or “Monthly retainer”." />
        <FieldGrid>
          <FieldBlock
            label="Shape"
            hint="Only changes how it is described. The payments are the same rows."
          />
          <FieldBlock label="Every" />
        </FieldGrid>
        <FieldGrid cols={3}>
          <FieldBlock label="Amount per payment" hint="The usual way." />
          <FieldBlock label="…or a total to divide" hint="Split evenly; the last payment takes the odd cent." />
          <FieldBlock label="Currency" />
        </FieldGrid>
        <FieldGrid cols={3}>
          <FieldBlock label="First payment" hint="Empty = today." />
          <FieldBlock
            label="Number of payments"
            hint="An open-ended retainer: leave a year here and extend it later."
          />
          <FieldBlock label="Ends" hint="Optional, and shown to the client. Blank = open-ended." />
        </FieldGrid>
        <div aria-hidden className="rounded-md border border-line bg-raised/30 p-3">
          <p className="font-mono text-[calc(10px*var(--text-scale,1))] uppercase tracking-wider text-faint touch:text-xs">
            What this writes
          </p>
          <SkeletonLines lines={2} className="mt-2" lineClassName={T13} />
        </div>
        <FieldGrid>
          <FieldBlock label="Status" hint="A draft is invisible to the client, payments and all." />
        </FieldGrid>
        <FieldBlock
          label="Note"
          textarea
          hint="Shown to the client verbatim: how to pay, what the retainer covers."
        />
        <CheckboxRow label="Visible to the client straight away" />
      </CreateBody>
    </FormScreenSkeleton>
  );
}

// ---------------------------------------------------------------------------
// Registry
// ---------------------------------------------------------------------------

const PROJECT = "^/work/projects/[^/]+";

export const workRoutes: RouteShape[] = [
  { match: /^\/work\/?$/, render: () => <WorkIndexSkeleton /> },
  // Redirects to /work?tab=ideas.
  { match: /^\/work\/ideas\/?$/, render: () => <WorkIndex tab="ideas" /> },
  { match: /^\/work\/ideas\/new\/?$/, render: () => <NewIdeaSkeleton project={false} /> },
  { match: /^\/work\/ideas\/[^/]+\/?$/, render: () => <IdeaSkeleton /> },
  { match: /^\/work\/projects\/new\/?$/, render: () => <NewProjectSkeleton /> },
  { match: new RegExp(`${PROJECT}/client/new-invoice/?$`), render: () => <NewInvoiceSkeleton /> },
  { match: new RegExp(`${PROJECT}/client/new-link/?$`), render: () => <NewLinkSkeleton /> },
  { match: new RegExp(`${PROJECT}/client/new-milestone/?$`), render: () => <NewMilestoneSkeleton /> },
  { match: new RegExp(`${PROJECT}/client/new-payment-plan/?$`), render: () => <NewPaymentPlanSkeleton /> },
  { match: new RegExp(`${PROJECT}/client/?$`), render: (p) => <ClientViewSkeleton id={projectIdOf(p)} /> },
  { match: new RegExp(`${PROJECT}/ideas/new/?$`), render: () => <NewIdeaSkeleton project /> },
  { match: new RegExp(`${PROJECT}/ideas/?$`), render: (p) => <ProjectIdeasSkeleton id={projectIdOf(p)} /> },
  { match: new RegExp(`${PROJECT}/intake/?$`), render: (p) => <IntakeSkeleton id={projectIdOf(p)} /> },
  { match: new RegExp(`${PROJECT}/?$`), render: () => <ProjectSkeleton /> },
];
