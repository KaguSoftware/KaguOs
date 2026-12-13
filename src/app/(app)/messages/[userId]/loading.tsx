import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { PANE_FOOT_PB } from "@/lib/messages-shared";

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
 * The thread pane while it loads.
 *
 * The team app has no generic loading file any more (elsewhere the previous
 * screen stays up and the shell's progress bar shows the wait; see
 * shell/route-progress.tsx). This segment keeps its own boundary because a
 * thread switch should show the thread's shape at once rather than hold the
 * old conversation on screen. When it was added, the fallback it replaced was
 * the app-wide generic one, shaped like the dashboard. Because the
 * conversation list now lives in the layout, this boundary replaces only the
 * right-hand pane and the list beside it never blinks.
 *
 * On a phone the real thread has no header of its own (its name and back
 * chevron are in the nav bar), so neither does this: the nav bar already shows
 * the back chevron while it loads, so the bar doesn't jump when the name lands,
 * and the bubbles start right under it. The composer block pads like the real
 * one (PANE_FOOT_PB, shared with the composer), so the foot doesn't shift
 * either.
 */
export default function Loading() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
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
          <div
            key={i}
            className={b.mine ? "flex justify-end" : "flex justify-start"}
          >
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
