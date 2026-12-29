import { Search, SlidersHorizontal } from "lucide-react";
import {
  BadgeSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  skeletonWidth,
} from "@/components/ui/skeletons";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";
import { CONTROL, InlineBar, T13 } from "@/components/skeletons/routes/work";

/*
 * Loading shapes for /testing, drawn by RouteSkeleton (../route-skeleton.tsx)
 * from any loading boundary, including the app-wide one. It mirrors the page
 * and its board (components/testing/board.tsx); keep them in step when either
 * changes. Shared Build helpers live in ./work.tsx.
 */

/** The status filters on desktop (STATUS_LABEL in lib/testing.ts). */
const FILTERS = ["All", "Untested", "Broken", "Retest", "Blocked", "Works", "Stale"];

/**
 * One project tab on the board's hand-built rail (user-written names, so not
 * TabStrip): the selected one underlined.
 */
function ProjectTab({ active, width }: { active?: boolean; width: string }) {
  return (
    <span
      className={cn(
        "chrome flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm touch:min-h-11",
        active
          ? "border-primary-dim font-medium text-ink max-md:[border-bottom-color:var(--section-accent,var(--primary-dim))]"
          : "border-transparent text-muted"
      )}
    >
      <SkeletonLine width={width} />
    </span>
  );
}

/** CaseRow (components/testing/case-row.tsx), collapsed: phone and desktop. */
function CaseRowSkeleton({ i }: { i: number }) {
  return (
    <li>
      <div className="flex items-center gap-0.5 ps-3 pe-1 md:hidden">
        <span className="flex min-h-[3.75rem] min-w-0 flex-1 items-start gap-2 py-2.5">
          <SkeletonBlock className="mt-0.5 size-5 shrink-0 rounded-full" />
          <span className="min-w-0 flex-1">
            <SkeletonLine
              className="text-[calc(15px*var(--text-scale,1))] leading-snug"
              width={skeletonWidth(i)}
            />
            <span className="mt-1 flex items-center gap-2 text-xs">
              <BadgeSkeleton width="w-12" />
              <InlineBar width="w-20" />
            </span>
          </span>
        </span>
      </div>
      <div className="hidden items-center gap-3 px-3 py-2.5 md:flex">
        <span className="flex min-w-0 flex-1 items-center gap-2.5">
          <SkeletonBlock className="size-4 shrink-0 rounded-full" />
          <span className="inline-flex w-[4.75rem] justify-center rounded-full border border-line px-2 py-px text-xs">
            <span className="flex h-[1lh] items-center">
              <span className="block h-[0.7em] w-10 animate-pulse rounded-md bg-raised" />
            </span>
          </span>
          <span className="min-w-0 flex-1">
            <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
            <SkeletonLine className="text-[calc(12px*var(--text-scale,1))]" width="w-28" />
          </span>
        </span>
        <span className="flex shrink-0 gap-1">
          <SkeletonBlock className="h-7 w-14 touch:h-9" />
          <SkeletonBlock className="h-7 w-14 touch:h-9" />
        </span>
      </div>
    </li>
  );
}

/** A group (components/testing/group-tree.tsx): its header row, then cases. */
function GroupSkeleton({ rows, offset }: { rows: number; offset: number }) {
  return (
    <section>
      <div className="flex min-h-8 items-center gap-2 px-1 touch:min-h-11">
        <SkeletonBlock className="size-3.5 shrink-0" />
        <SkeletonLine className="text-xs" width="w-28" />
      </div>
      <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {Array.from({ length: rows }, (_, i) => (
          <CaseRowSkeleton key={i} i={i + offset} />
        ))}
      </ul>
    </section>
  );
}

/** How far the project is: the count line and the status bar. */
export function ProgressSkeleton() {
  return (
    <div aria-hidden className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <SkeletonLine className="text-sm" width="w-32" />
        <SkeletonLine className="text-[calc(12px*var(--text-scale,1))]" width="w-40" />
      </div>
      <SkeletonBlock className="mt-2 h-1.5 w-full rounded-full" />
    </div>
  );
}

/** The checks themselves. The board draws this too, while a project loads. */
export function ChecksSkeleton() {
  return (
    <div aria-hidden className="space-y-4">
      <GroupSkeleton rows={4} offset={0} />
      <GroupSkeleton rows={3} offset={4} />
    </div>
  );
}

/** app/(app)/testing/page.tsx */
function TestingSkeleton() {
  return (
    // "Add checks" in the header is for people who can write: left out.
    <ScreenSkeleton title="Kagu Testing" description="What's been checked, what works, what doesn't.">
      <div aria-hidden className="space-y-4">
        <div className="flex items-center border-b border-line">
          <div className="flex min-w-0 flex-1 gap-1 overflow-hidden">
            <ProjectTab active width="w-24" />
            <ProjectTab width="w-16" />
            <ProjectTab width="w-20" />
            <ProjectTab width="w-14" />
          </div>
        </div>

        {/* Where the project stands: the count line and the status bar. */}
        <ProgressSkeleton />

        {/* The toolbar: status filters (desktop), search, Filter (phone). */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 max-md:hidden">
            {FILTERS.map((label, i) => (
              <span
                key={label}
                className={cn(
                  "chrome inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 touch:min-h-11 touch:shrink-0",
                  T13,
                  i === 0 ? "border-line-strong bg-raised text-ink" : "border-transparent text-muted"
                )}
              >
                {label}
              </span>
            ))}
          </div>
          <div className="relative min-w-36 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 z-[1] size-3.5 -translate-y-1/2 text-faint" />
            <span className={CONTROL} />
          </div>
          <span className="chrome inline-flex h-9 max-w-[45%] items-center gap-2 rounded-md border border-line px-3.5 text-sm text-muted touch:h-11 md:hidden">
            <SlidersHorizontal className="size-4 shrink-0" />
            <SkeletonLine className="text-sm" width="w-14" />
          </span>
        </div>

        <ChecksSkeleton />
      </div>
    </ScreenSkeleton>
  );
}

export const testingRoutes: RouteShape[] = [{ match: /^\/testing\/?$/, render: () => <TestingSkeleton /> }];
