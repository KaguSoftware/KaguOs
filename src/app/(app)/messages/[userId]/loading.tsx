import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/shell/page-header";

/**
 * composer.tsx's PANE_FOOT_PB, copied: that module is "use client", and a
 * Server Component importing a plain value from one gets a client reference,
 * not the string. Keep the two in step.
 */
const PANE_FOOT_PB =
  "pb-[max(1rem,calc(var(--kb-safe,env(safe-area-inset-bottom))-var(--tabbar-h,0px)))]";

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
 * Before this existed the segment fell through to `(app)/loading.tsx`, which is
 * deliberately generic — a page header plus three big blocks, i.e. the shape of
 * the dashboard. So opening a chat, and every switch between chats, flashed a
 * silhouette that looked nothing like the thing arriving. Because the
 * conversation list now lives in the layout, this boundary replaces only the
 * right-hand pane and the list beside it never blinks.
 *
 * On a phone the real thread has no header of its own (its name and back
 * chevron are in the nav bar), so neither does this: the nav bar already shows
 * the back chevron while it loads, so the bar doesn't jump when the name lands,
 * and the bubbles start right under it. The composer block pads like the real
 * one (PANE_FOOT_PB, above), so the foot doesn't shift either.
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
