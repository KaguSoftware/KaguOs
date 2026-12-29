import {
  ChipRowSkeleton,
  ListGroupSkeleton,
  PanelRowsSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
} from "@/components/ui/skeletons";
import type { RouteShape } from "@/components/skeletons/types";

/* /agreed, /digest and /calendar. The Agreed tab strip belongs to its layout, which
   stays on screen between these pages, so it is not drawn here. */

function Sections({ rows }: { rows: number[] }) {
  return (
    <div className="space-y-8" aria-hidden>
      {rows.map((n, i) => (
        <section key={i}>
          <SkeletonLine className="mb-2 text-[calc(15px*var(--text-scale,1))]" width="w-32" />
          <div className="rounded-lg border border-line bg-surface">
            <PanelRowsSkeleton rows={n} />
          </div>
        </section>
      ))}
    </div>
  );
}

export const agreedRoutes: RouteShape[] = [
  {
    match: (p) => /^\/agreed\/meetings\/./.test(p),
    render: () => (
      <ScreenSkeleton text back="/agreed/meetings" description>
        <Sections rows={[2, 3]} />
      </ScreenSkeleton>
    ),
  },
  {
    match: (p) => p === "/agreed/meetings",
    render: () => (
      <ScreenSkeleton title="Meetings" description="Open one when the call starts. Past ones stay here." phoneDescription={false} action>
        <SkeletonBlock className="mb-4 h-9 w-full max-w-md touch:h-11" />
        <ListGroupSkeleton rows={6} subtitle />
      </ScreenSkeleton>
    ),
  },
  {
    match: (p) => p === "/agreed/decisions",
    render: () => (
      <ScreenSkeleton title="Decisions" description="Everything we decided. A replaced one stays, crossed out." phoneDescription={false}>
        <SkeletonBlock className="mb-4 h-8 w-32" />
        <SkeletonBlock className="mb-4 h-9 w-full max-w-md touch:h-11" />
        <ListGroupSkeleton rows={6} subtitle />
      </ScreenSkeleton>
    ),
  },
  {
    match: (p) => p === "/agreed/projects",
    render: () => (
      <ScreenSkeleton title="Projects" description="Who owns what, and the next goal." phoneDescription={false}>
        <SkeletonBlock className="mb-4 h-9 w-full sm:w-64" />
        <div className="grid gap-4 md:grid-cols-2" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="h-44 rounded-lg" />
          ))}
        </div>
      </ScreenSkeleton>
    ),
  },
  {
    match: (p) => p === "/agreed/weekly",
    render: () => (
      <ScreenSkeleton title="Weekly call" description action>
        <Sections rows={[2, 2, 2]} />
      </ScreenSkeleton>
    ),
  },
  {
    match: (p) => p === "/agreed",
    render: () => (
      <ScreenSkeleton title="Agreed" description="What you owe, what is late, and what was decided." phoneDescription={false}>
        <Sections rows={[3, 2]} />
      </ScreenSkeleton>
    ),
  },
  {
    match: (p) => p === "/digest",
    render: () => (
      <ScreenSkeleton title="Last week">
        <div className="grid items-start gap-6 lg:grid-cols-2" aria-hidden>
          <SkeletonBlock className="h-64 rounded-lg" />
          <SkeletonBlock className="h-64 rounded-lg" />
        </div>
      </ScreenSkeleton>
    ),
  },
  {
    match: (p) => p === "/calendar",
    render: () => (
      <ScreenSkeleton title="Calendar" description="Everything with a date, from the parts of KaguOS you can open." phoneDescription={false}>
        <SkeletonLine className="mb-4 text-[calc(18px*var(--text-scale,1))]" width="w-40" />
        <ChipRowSkeleton />
        <div className="mt-4 gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem]" aria-hidden>
          <SkeletonBlock className="h-80 rounded-lg md:h-[42rem]" />
          <SkeletonBlock className="h-40 rounded-lg max-lg:mt-6" />
        </div>
      </ScreenSkeleton>
    ),
  },
];
