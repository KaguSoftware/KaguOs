import { Pin } from "lucide-react";
import {
  BadgeSkeleton,
  ChipRowSkeleton,
  ChipSkeleton,
  FormSkeleton,
  ListCellSkeleton,
  ListGroupSkeleton,
  PanelRowsSkeleton,
  PanelSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  SkeletonLines,
  StatTilesSkeleton,
} from "@/components/ui/skeletons";
import { MessagesSkeleton } from "@/components/messages/skeleton";
import { istanbulGreeting } from "@/lib/greeting";
import type { RouteShape } from "@/components/skeletons/types";

/*
 * The tab roots and top-level screens that aren't a section: Home, More,
 * Account, Messages, Urgent. Each mirrors its page (named beside it); keep
 * them in step when the page's structure changes.
 */

/** app/(app)/page.tsx */
function DashboardSkeleton() {
  return (
    // Phone: the nav bar carries the time-of-day greeting; the name lands with
    // the page ("Morning" becomes "Morning, Majed"). The tagline is hidden on
    // a phone, so the header takes no room there.
    <ScreenSkeleton
      phoneTitle={istanbulGreeting()}
      text
      description
      phoneDescription={false}
      titleWidth="w-64"
    >
      <div className="max-md:flex max-md:flex-col">
        {/* Pinboard: a board on desktop, bare notes on a phone. */}
        <div className="mb-6">
          <section className="min-w-0 rounded-lg border border-line bg-surface max-md:rounded-none max-md:border-0 max-md:bg-transparent">
            <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 max-md:border-b-0 max-md:px-0 max-md:pb-2 max-md:pt-0">
              <h2 className="flex items-center gap-1.5 text-[calc(18px*var(--text-scale,1))] font-semibold tracking-tight text-ink">
                <Pin className="size-3.5 text-faint" aria-hidden />
                Pinboard
              </h2>
            </header>
            <ul aria-hidden className="grid gap-2 p-3 max-md:p-0 sm:grid-cols-2 lg:grid-cols-3">
              {["", "max-sm:hidden", "max-lg:hidden"].map((hide, i) => (
                <li key={i} className={`flex min-w-0 flex-col gap-2 rounded-lg border border-line p-3 ${hide}`}>
                  <SkeletonLines lines={2} lineClassName="text-[calc(13px*var(--text-scale,1))]" />
                  <SkeletonLine className="text-[calc(11px*var(--text-scale,1))] touch:text-xs" width="w-20" />
                </li>
              ))}
            </ul>
          </section>
        </div>
        {/* "Needs you": a bordered strip on desktop, the first row under the
            nav bar on a phone. */}
        <div className="mb-6 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 max-md:order-first max-md:-mx-4 max-md:mb-5 max-md:flex-nowrap max-md:overflow-hidden max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:py-0">
          <span className="chrome me-1 shrink-0 text-[calc(13px*var(--text-scale,1))] font-semibold uppercase tracking-wide text-ink">
            Needs you
          </span>
          <ChipSkeleton width="w-20" />
          <ChipSkeleton width="w-28" />
        </div>
      </div>

      <ChipRowSkeleton className="mb-6" count={3} />

      <PanelSkeleton className="mb-6" heading="section" title="Reminders" action>
        <div aria-hidden className="flex flex-col gap-2 border-b border-line px-4 py-2.5 sm:flex-row sm:items-center">
          <SkeletonBlock className="h-8 w-full touch:h-11 sm:flex-1" />
          <div className="flex gap-2">
            <SkeletonBlock className="h-8 w-24 touch:h-11" />
            <SkeletonBlock className="h-8 w-16 touch:h-11" />
          </div>
        </div>
        <ul aria-hidden className="divide-y divide-line">
          {["w-48", "w-36", "w-56"].map((w) => (
            <li key={w} className="flex items-center gap-2.5 px-4 py-2">
              <SkeletonBlock className="size-4 shrink-0 rounded" />
              <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width={w} />
            </li>
          ))}
        </ul>
      </PanelSkeleton>

      <StatTilesSkeleton className="mb-6" count={4} />

      <PanelSkeleton heading="section" title="Recent activity">
        <PanelRowsSkeleton rows={6} leading />
      </PanelSkeleton>
    </ScreenSkeleton>
  );
}

/** app/(app)/more/page.tsx */
function MoreSkeleton() {
  return (
    <ScreenSkeleton title="More" className="mx-auto w-full max-w-xl">
      <div className="space-y-6">
        {/* Assistant or Urgent, Learn, Admin: depends on the person. */}
        <ListGroupSkeleton rows={2} leading="tile" />
        <ListGroupSkeleton>
          <ListCellSkeleton leading="avatar" subtitle titleWidth="w-32" />
          <ListCellSkeleton leading="avatar" subtitle titleWidth="w-16" />
          <ListCellSkeleton leading="tile" title="Search" chevron={false} />
        </ListGroupSkeleton>
        <ListGroupSkeleton>
          <ListCellSkeleton leading="tile" titleWidth="w-20" chevron={false} />
        </ListGroupSkeleton>
        <ListGroupSkeleton header="About" rows={4} leading="tile" />
      </div>
    </ScreenSkeleton>
  );
}

/** One option box of TextSizeForm (components/account/text-size-form.tsx). */
function TextSizeOptions() {
  return (
    <div aria-hidden className="grid grid-cols-4 gap-1.5">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className="flex min-h-11 flex-col items-center gap-1 rounded-md border border-line px-2 py-3"
        >
          <span className="flex h-7 items-end">
            <SkeletonBlock className="h-4 w-5" />
          </span>
          <SkeletonLine className="text-[calc(11px*var(--text-scale,1))] touch:text-xs" width="w-8" />
        </span>
      ))}
    </div>
  );
}

/** app/(app)/account/page.tsx: a grouped list on a phone, panels on desktop. */
function AccountSkeleton() {
  return (
    <ScreenSkeleton title="Account" back="/more" description>
      <div className="space-y-6 md:hidden">
        <ListGroupSkeleton header="Display">
          <div>
            <p className="chrome px-4 pt-3 text-[calc(16px*var(--text-scale,1))] text-ink">Text size</p>
            <div className="space-y-3 px-4 pb-3 pt-2.5">
              <TextSizeOptions />
              <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-56" />
            </div>
          </div>
        </ListGroupSkeleton>
        <ListGroupSkeleton header="Profile">
          <ListCellSkeleton title="Name" trailing />
          <ListCellSkeleton title="Color" trailing />
          <ListCellSkeleton title="Password" />
        </ListGroupSkeleton>
        <ListGroupSkeleton header="Message alerts" footer>
          <ListCellSkeleton
            title="Message sound"
            subtitle
            chevron={false}
            trailing={<SkeletonBlock className="size-5" />}
          />
          <ListCellSkeleton title="Play the sound" leading={<SkeletonBlock className="size-[18px]" />} chevron={false} />
        </ListGroupSkeleton>
        <ListGroupSkeleton header="Your sections">
          <div className="flex flex-wrap gap-1.5 px-4 py-3">
            <BadgeSkeleton width="w-10" />
            <BadgeSkeleton width="w-14" />
            <BadgeSkeleton width="w-12" />
          </div>
        </ListGroupSkeleton>
      </div>

      <div className="grid max-w-2xl gap-6 max-md:hidden">
        <PanelSkeleton title="Profile">
          <div className="p-4">
            <FormSkeleton fields={1} />
          </div>
        </PanelSkeleton>
        <PanelSkeleton title="Your color">
          <div className="flex flex-wrap gap-2 p-4">
            {Array.from({ length: 8 }, (_, i) => (
              <SkeletonBlock key={i} className="size-7 rounded-full" />
            ))}
          </div>
        </PanelSkeleton>
        <PanelSkeleton title="Text size">
          <div className="space-y-3 p-4">
            <TextSizeOptions />
            <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-56" />
          </div>
        </PanelSkeleton>
        <PanelSkeleton title="Message alerts" rows={2} />
        <PanelSkeleton title="Password">
          <div className="p-4">
            <FormSkeleton fields={2} />
          </div>
        </PanelSkeleton>
      </div>
    </ScreenSkeleton>
  );
}

/**
 * app/(app)/urgent/page.tsx. The title, description and field label are
 * the page's fixed copy (the description can wrap to two lines on a phone,
 * so drawing it for real keeps that height right); keep them in step.
 */
function UrgentSkeleton() {
  return (
    <ScreenSkeleton
      title="Urgent"
      description="For things that can't wait. It buzzes Majed's phone."
      className="mx-auto w-full max-w-2xl"
    >
      <div className="space-y-8">
        <div className="space-y-3">
          <p className="text-[calc(13px*var(--text-scale,1))] text-muted">What&rsquo;s urgent?</p>
          {/* The 3-row textarea: three 16px lines, py-2 and its border. */}
          <SkeletonBlock className="h-[calc(4.5em+1rem+2px)] w-full rounded-lg border border-line text-[calc(16px*var(--text-scale,1))]" />
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <SkeletonLine className="text-xs" width="w-72" />
            <SkeletonBlock className="h-9 w-32 touch:h-11 max-md:w-full" />
          </div>
        </div>
        <section>
          <h2 className="mb-3 text-[calc(18px*var(--text-scale,1))] font-semibold text-ink">Alerts you sent</h2>
          <ListGroupSkeleton rows={3} subtitle className="md:hidden" />
          <div className="rounded-lg border border-line bg-surface max-md:hidden">
            <PanelRowsSkeleton rows={3} trailing />
          </div>
        </section>
      </div>
    </ScreenSkeleton>
  );
}

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/");

export const coreRoutes: RouteShape[] = [
  { match: (p) => p === "/", render: () => <DashboardSkeleton /> },
  { match: under("/more"), render: () => <MoreSkeleton /> },
  { match: under("/account"), render: () => <AccountSkeleton /> },
  { match: under("/messages"), render: (p) => <MessagesSkeleton pathname={p} /> },
  { match: under("/urgent"), render: () => <UrgentSkeleton /> },
];
