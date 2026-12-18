import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { SkeletonLine, skeletonWidth } from "@/components/ui/skeletons";
import { PageHeader } from "@/components/shell/page-header";
import { PANE_FOOT_PB } from "@/lib/messages-shared";
import { accentVar } from "@/lib/section-accent";

/** Widths that read as conversation rather than as a list of equal blocks. */
const BUBBLES: { mine: boolean; w: string }[] = [
  { mine: false, w: "w-48" },
  { mine: true, w: "w-32" },
  { mine: true, w: "w-56" },
  { mine: false, w: "w-40" },
  { mine: false, w: "w-64" },
  { mine: true, w: "w-24" },
  { mine: false, w: "w-52" },
];

/**
 * The thread pane while it loads (messages/[userId]/loading.tsx, and the
 * app-wide fallback when a thread is opened from outside Messages).
 *
 * On a phone the real thread has no header of its own (its name and back
 * chevron are in the nav bar), so neither does this: the nav bar already shows
 * the back chevron while it loads, so the bar doesn't jump when the name lands,
 * and the bubbles start right under it. The composer block pads like the real
 * one (PANE_FOOT_PB, shared with the composer), so the foot doesn't shift
 * either.
 */
export function ThreadSkeleton() {
  return (
    <div aria-busy="true" className="flex min-h-0 flex-1 flex-col">
      <span role="status" className="sr-only">
        Loading
      </span>
      <div className="md:hidden">
        <PageHeader title="Messages" back="/messages" />
      </div>
      {/* Desktop: same shape as the real header, a display-size name and one
          status line. */}
      <header className="border-b border-line pb-4 pt-6 max-md:hidden md:pt-8">
        <Skeleton className="h-7 w-48 md:h-9 md:w-64" />
        <Skeleton className="mt-2 h-3 w-24" />
      </header>
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden py-4">
        {BUBBLES.map((b, i) => (
          <div key={i} className={b.mine ? "flex justify-end" : "flex justify-start"}>
            <Skeleton className={`h-10 ${b.w} max-w-[88%] rounded-2xl`} />
          </div>
        ))}
      </div>
      <div className={`pt-2 ${PANE_FOOT_PB}`}>
        <Skeleton className="h-[3.25rem] w-full rounded-2xl" />
      </div>
    </div>
  );
}

/**
 * ThreadList's shape (components/messages/thread-list.tsx): the desktop
 * display title and rule (static chrome, so drawn for real), the team room,
 * then conversations: 22px uppercase names over a 13px preview, 56px rows on
 * touch, the 8px + 8px phone gutter.
 */
function ThreadListSkeleton() {
  return (
    <div aria-hidden className="relative flex h-full min-h-0 flex-col overflow-hidden px-2 pb-6 max-md:pt-2 md:px-4">
      <header className="px-2 pb-4 pt-6 max-md:hidden md:pt-8">
        <p className="pb-[0.08em] text-[calc(40px*var(--text-scale,1))] leading-none font-semibold uppercase tracking-[-0.045em] text-ink">
          Messages
        </p>
        <span
          className="mt-3 block h-[3px] w-12 rounded-full"
          style={{ backgroundColor: accentVar("messages") }}
        />
      </header>
      {Array.from({ length: 7 }, (_, i) => (
        <div key={i}>
          {i === 1 && (
            <div className="px-2 pb-1 pt-6">
              <SkeletonLine className="text-xs" width="w-24" />
            </div>
          )}
          <div className="flex items-start gap-3 rounded-lg px-2 py-2.5 touch:min-h-14">
            <span className="grid h-[calc(22px*var(--text-scale,1))] w-4 shrink-0 place-items-center">
              <Skeleton className="size-2.5 rounded-full" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block pb-[0.08em]">
                <SkeletonLine
                  className="text-[calc(22px*var(--text-scale,1))] leading-none"
                  width={skeletonWidth(i)}
                />
              </span>
              <SkeletonLine className="mt-1 text-[calc(13px*var(--text-scale,1))]" width="w-52" />
            </span>
            <SkeletonLine className="shrink-0 pt-0.5 text-xs" width="w-8" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * The whole Messages workspace while its layout loads (the app-wide fallback
 * on the way into Messages): messages/layout.tsx's full-height box and
 * MessagesPanes' two panes, with the same "which pane does a phone see" rule
 * (the list at /messages, the thread anywhere below it).
 */
export function MessagesSkeleton({ pathname }: { pathname: string }) {
  const inThread = pathname !== "/messages";
  return (
    <div className="flex h-[calc(100dvh-var(--navbar-h,var(--header-h,0px))-var(--tabbar-h,0px)-var(--kb,0px))] min-h-0 flex-col md:h-[calc(100dvh-var(--teambar-h,0px))]">
      <div className="flex min-h-0 flex-1">
        <aside
          aria-busy="true"
          className={cn(
            "min-h-0 w-full shrink-0 bg-surface md:block md:w-80 md:border-r md:border-line lg:w-96",
            inThread ? "hidden" : "block"
          )}
        >
          {!inThread && (
            <span role="status" className="sr-only">
              Loading
            </span>
          )}
          <ThreadListSkeleton />
        </aside>
        <div
          className={cn(
            "flex min-h-0 min-w-0 flex-1 flex-col px-4 md:px-8 lg:px-12",
            inThread ? "flex" : "hidden md:flex"
          )}
        >
          {inThread ? (
            <ThreadSkeleton />
          ) : (
            // The desktop resting pane ("Pick a conversation."): its two
            // display lines, rule and sentence.
            <div aria-hidden className="flex min-h-0 flex-1 flex-col justify-center py-10">
              <div className="text-[calc(clamp(44px,6vw,88px)*var(--text-scale,1))] leading-[0.92]">
                <SkeletonLine width="w-[4.5em]" />
                <SkeletonLine width="w-[8em]" />
              </div>
              <span
                className="mt-3 block h-[3px] w-12 rounded-full"
                style={{ backgroundColor: accentVar("messages") }}
              />
              <div className="mt-5 max-w-md text-[calc(15px*var(--text-scale,1))]">
                <SkeletonLine width="w-full" />
                <SkeletonLine width="w-2/3" />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
