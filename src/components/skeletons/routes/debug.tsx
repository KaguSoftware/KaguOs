import { ChevronDown, ImagePlus, ListPlus, MoreHorizontal, Plus, Search, SlidersHorizontal } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import {
  BadgeSkeleton,
  FormScreenSkeleton,
  ScreenHeaderSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  skeletonWidth,
} from "@/components/ui/skeletons";
import { CURRENT_ACCENT } from "@/lib/section-accent";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";
import { CONTROL, CreateBody, FieldBlock, FieldGrid, InlineBar, T13 } from "@/components/skeletons/routes/work";

/*
 * Loading shapes for /debug and everything under it, drawn by RouteSkeleton
 * (../route-skeleton.tsx) from any loading boundary, including the app-wide
 * one. Each mirrors its page (named beside it); keep them in step when the
 * page's structure changes. Shared Build helpers live in ./work.tsx.
 */

/** One board tab on the rail (components/debug/board.tsx). */
function BoardTab({ label, active }: { label?: string; active?: boolean }) {
  return (
    <span
      className={cn(
        "chrome flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm touch:min-h-11",
        active ? "border-(--section-accent) font-medium text-ink" : "border-transparent text-muted"
      )}
    >
      {label ?? <SkeletonLine width="w-20" />}
    </span>
  );
}

const PRESETS = ["Active", "Mine", "Done", "All"];
const STATES = ["Open", "In progress", "Done"];

/** TaskRow (components/debug/task-row.tsx), collapsed. */
function TaskRowSkeleton({ i }: { i: number }) {
  return (
    <li className="px-4 py-3">
      <div className="grid grid-cols-1 items-center gap-x-3 gap-y-2 md:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <div className="flex w-full min-w-0 items-start gap-2">
          <SkeletonBlock className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <SkeletonLine className="text-sm font-medium" width={skeletonWidth(i)} />
            {/* Phone: state and holder restated in words. */}
            <SkeletonLine className="mt-0.5 text-xs md:hidden" width="w-28" />
            <SkeletonLine className="mt-0.5 text-xs" width="w-36" />
          </span>
          <ChevronDown aria-hidden className="mt-0.5 size-4 shrink-0 text-faint md:hidden" />
        </div>
        {/* Badges: their own line under the title on a phone. */}
        <div className="col-span-full order-last flex flex-wrap items-center gap-1.5 md:order-0 md:col-span-1">
          <BadgeSkeleton width="w-14" />
        </div>
        <div className="hidden overflow-hidden rounded-md border border-line md:flex">
          {STATES.map((state) => (
            <span key={state} className="chrome px-2 py-1 text-xs text-faint touch:min-h-11 touch:px-3">
              {state}
            </span>
          ))}
        </div>
        <div className="hidden items-center gap-1.5 md:flex md:w-40 md:justify-end">
          <SkeletonBlock className="h-7 w-20 touch:h-9" />
        </div>
      </div>
    </li>
  );
}

/** app/(app)/debug/page.tsx + components/debug/board.tsx */
function DebugBoardSkeleton() {
  return (
    <ScreenSkeleton
      title="Kagu Debug"
      phoneTitle="Debug"
      description="See what's left, claim what you want."
      actions={<NavAction href="/debug/new" label="New task" icon={<Plus />} />}
    >
      <div aria-hidden className="space-y-3">
        {/* The board rail: All boards, General, then one per project. The
            focus banner above it only shows when one is set. */}
        <div className="flex items-center border-b border-line">
          <div className="flex min-w-0 flex-1 gap-1 overflow-hidden">
            <BoardTab label="All boards" active />
            <BoardTab label="General" />
            <BoardTab />
            <BoardTab />
            <BoardTab />
          </div>
        </div>

        {/* The toolbar: quick views, search, assignee, Filters, Select
            (touch), the ⋯ menu, the live line. */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {PRESETS.map((label, i) => (
              <span
                key={label}
                className={cn(
                  "chrome flex items-center rounded-md px-2.5 py-1.5 touch:min-h-11",
                  T13,
                  i === 0 ? "bg-raised text-ink" : "text-muted"
                )}
              >
                {label}
              </span>
            ))}
          </div>
          <div className="relative min-w-36 flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 z-[1] size-4 -translate-y-1/2 text-faint" />
            <span className={CONTROL} />
          </div>
          <span className={cn(CONTROL, "shrink-0 sm:w-36")} />
          <span className="chrome flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm text-muted touch:h-11">
            <SlidersHorizontal className="size-3.5" />
            Filters
          </span>
          <span className="chrome hidden h-11 items-center rounded-md border border-line bg-raised px-3 text-sm text-muted touch:inline-flex">
            Select
          </span>
          <span className="chrome flex h-9 items-center rounded-md border border-line bg-raised px-2.5 text-muted touch:h-11 touch:px-3">
            <MoreHorizontal className="size-4" />
          </span>
          <p className="flex items-center gap-2 text-xs text-faint">
            <span className="size-1.5 rounded-full bg-line-strong" />
            <InlineBar width="w-20" />
          </p>
        </div>

        <div className="rounded-lg border border-line bg-surface">
          <ul className="divide-y divide-line">
            {Array.from({ length: 7 }, (_, i) => (
              <TaskRowSkeleton key={i} i={i} />
            ))}
          </ul>
        </div>
      </div>
    </ScreenSkeleton>
  );
}

/** app/(app)/debug/new/page.tsx + components/debug/new-task-form.tsx */
function NewTaskSkeleton() {
  return (
    <FormScreenSkeleton
      title="New debug task"
      hint="Posted unassigned. Whoever wants it claims it from the board."
    >
      <CreateBody>
        <FieldBlock label="Title" />
        <FieldGrid>
          <FieldBlock label="Board" hint="Which project's board it belongs to." />
          <FieldBlock label="Kind" hint="Repairing something, or building something new." />
        </FieldGrid>
        <FieldGrid>
          <FieldBlock label="Priority" />
          <FieldBlock label="Deadline" hint="Optional. When this should be done by." />
        </FieldGrid>
        {/* "Suggest for" sits in this grid for the Work team only; the grid
            itself (and its gap) is always there. */}
        <FieldGrid />
        <FieldBlock
          label="Details"
          rows={6}
          hint="Steps to reproduce, links, context: whatever helps the person who claims it."
        />
        <div aria-hidden className="space-y-1.5">
          <span className={cn("block font-medium text-muted", T13)}>Screenshots</span>
          <div>
            <span className={cn("chrome inline-flex items-center gap-1.5 text-faint touch:min-h-11", T13)}>
              <ImagePlus className="size-3.5" aria-hidden />
              Attach image
            </span>
            <span className="ms-2 text-[calc(11px*var(--text-scale,1))] text-faint touch:hidden">
              or paste a screenshot
            </span>
          </div>
          <p className={cn("text-faint", T13)}>
            Optional. A picture of the bug says more than the description will.
          </p>
        </div>
      </CreateBody>
    </FormScreenSkeleton>
  );
}

/**
 * app/(app)/debug/brainstorm/page.tsx + components/debug/brainstorm.tsx, the
 * capture phase. The screen draws its own display header (desktop) and a
 * PageHeader only for the phone's nav bar (title + back to the board).
 */
function BrainstormSkeleton() {
  return (
    <div aria-busy="true" className="mx-auto max-w-2xl">
      <span role="status" className="sr-only">
        Loading
      </span>
      <div className="md:hidden">
        <ScreenHeaderSkeleton title="Brainstorm" back="/debug" />
      </div>
      <header className="mb-8 flex items-start justify-between gap-3 max-md:mb-5">
        <div>
          <div className="max-md:hidden">
            <p className="overflow-hidden pb-[0.08em] text-[calc(28px*var(--text-scale,1))] leading-[1.02] font-semibold uppercase tracking-[-0.04em] text-ink md:text-[calc(40px*var(--text-scale,1))]">
              Brainstorm
            </p>
            <span
              aria-hidden
              className="mt-3 block h-[3px] w-12 rounded-full"
              style={{ backgroundColor: CURRENT_ACCENT }}
            />
          </div>
          <p className="mt-3 text-sm text-muted max-md:mt-0">
            <span className="touch:hidden">
              Spam titles. Enter adds a line; nothing posts until you hit Done.
            </span>
            <span className="hidden touch:inline">
              Spam titles. Each one adds a line; nothing posts until you tap Done.
            </span>
          </p>
        </div>
        <SkeletonBlock className="h-7 w-9 shrink-0 touch:h-9 max-md:hidden" />
      </header>

      <div aria-hidden className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <ListPlus className="pointer-events-none absolute start-3 top-1/2 z-[1] size-4 -translate-y-1/2 text-primary-dim" />
          <span className="block h-11 w-full animate-pulse rounded-lg border border-line bg-raised" />
        </div>
        <SkeletonBlock className="hidden h-11 w-20 touch:inline-flex" />
        <span className={cn(CONTROL, "sm:w-44")} />
      </div>

      <p
        className={cn(
          "mt-4 rounded-lg border border-dashed border-line px-4 py-8 text-center text-faint",
          T13
        )}
      >
        The list builds here as you type. Paste a multi-line list to add it all at once.
      </p>

      <div aria-hidden className="mt-5 flex items-center gap-3">
        <SkeletonBlock className="h-9 w-44 touch:h-11" />
        <SkeletonBlock className="h-9 w-20 touch:h-11" />
      </div>
    </div>
  );
}

export const debugRoutes: RouteShape[] = [
  { match: /^\/debug\/?$/, render: () => <DebugBoardSkeleton /> },
  { match: /^\/debug\/new\/?$/, render: () => <NewTaskSkeleton /> },
  { match: /^\/debug\/brainstorm\/?$/, render: () => <BrainstormSkeleton /> },
];
