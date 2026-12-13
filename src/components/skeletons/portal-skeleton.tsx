"use client";

import { usePathname } from "next/navigation";
import {
  BadgeSkeleton,
  FormSkeleton,
  PanelRowsSkeleton,
  PanelSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
} from "@/components/ui/skeletons";
import { matches } from "@/components/skeletons/types";
import { portalRoutes } from "@/components/skeletons/routes/portal";

/*
 * The client portal's loading screen, the portal's twin of RouteSkeleton
 * (route-skeleton.tsx; the notes there on which boundary catches a navigation
 * and why the pathname is the destination apply here too).
 *
 * The portal is bilingual and Arabic reads right to left, so nothing here is
 * a word: every label the real page would show translated is a bar, and the
 * screen reader hears `aria-busy` rather than an English "Loading". Layout
 * uses logical properties only, so the bars mirror with the page. The phone
 * nav bar (title, account button, back chevron) is the portal shell's own and
 * follows the pathname by itself, so nothing here has to keep it right.
 *
 * PageHeader in the portal is the full header at every width (it has no
 * nav-bar slot outside the team shell), which ScreenSkeleton reproduces as is.
 */

/** One meter row of a business card: a small mono label and its value over a 4px bar. */
function MeterRow() {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <SkeletonLine className="font-mono text-[calc(10px*var(--text-scale,1))] touch:text-xs" width="w-16" />
        <SkeletonLine className="font-mono text-[calc(10px*var(--text-scale,1))] touch:text-xs" width="w-8" />
      </div>
      <div className="mt-1.5 flex items-center gap-3">
        <SkeletonBlock className="h-1 min-w-0 flex-1 rounded-full" />
        <SkeletonLine className="shrink-0 text-xs" width="w-8" />
      </div>
    </div>
  );
}

/** app/(client)/portal/page.tsx: the greeting, the one-line status, a card per business. */
function PortalDashboardSkeleton() {
  return (
    <ScreenSkeleton label={null} text description titleWidth="w-60">
      <div aria-hidden className="grid gap-8">
        {/* "What needs you" / "nothing needs you": one bordered line. */}
        <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3">
          <SkeletonBlock className="size-4 shrink-0" />
          <SkeletonLine className="min-w-0 flex-1 text-[calc(13px*var(--text-scale,1))]" width="w-48" />
        </div>
        <div className="grid gap-3">
          <section className="min-w-0 rounded-lg border border-line bg-surface p-4">
            <div className="flex items-center justify-between gap-4">
              <SkeletonLine className="text-sm" width="w-36" />
              <BadgeSkeleton width="w-14" />
            </div>
            <div className="mt-4 grid gap-3">
              <MeterRow />
              <MeterRow />
              <div className="flex items-center justify-between gap-4">
                <SkeletonLine className="font-mono text-[calc(10px*var(--text-scale,1))] touch:text-xs" width="w-20" />
                <SkeletonLine className="text-sm" width="w-24" />
              </div>
            </div>
            <div className="mt-4 border-t border-line pt-3">
              <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-56" />
            </div>
            <div className="mt-4 flex gap-4 touch:mt-2">
              {["w-12", "w-14", "w-12"].map((w, i) => (
                <span key={i} className="flex items-center touch:min-h-11">
                  <SkeletonLine className="font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs" width={w} />
                </span>
              ))}
            </div>
          </section>
        </div>
      </div>
    </ScreenSkeleton>
  );
}

/**
 * The backup: a portal page header (title and description as bars) over two
 * panels. /portal/inputs/<project> has no page header (its form owns a sticky
 * one), so it gets a form instead.
 */
function GenericPortalSkeleton({ pathname }: { pathname: string }) {
  if (/^\/portal\/(?:inputs|project)\/[^/]+/.test(pathname)) {
    return (
      <div aria-busy="true" className="mx-auto max-w-3xl">
        <div aria-hidden className="mb-6 space-y-3 border-b border-line pb-4">
          <SkeletonLine className="text-[calc(22px*var(--text-scale,1))]" width="w-48" />
          <SkeletonBlock className="h-1 w-full rounded-full" />
        </div>
        <FormSkeleton fields={5} submit={false} />
      </div>
    );
  }
  return (
    <ScreenSkeleton label={null} description>
      <div aria-hidden className="grid gap-6">
        <PanelSkeleton title>
          <PanelRowsSkeleton rows={3} trailing />
        </PanelSkeleton>
        <PanelSkeleton title>
          <PanelRowsSkeleton rows={3} trailing />
        </PanelSkeleton>
      </div>
    </ScreenSkeleton>
  );
}

export function PortalSkeleton() {
  const pathname = usePathname();
  const shape = portalRoutes.find((route) => matches(route, pathname));
  if (shape) return shape.render(pathname);
  if (pathname === "/portal") return <PortalDashboardSkeleton />;
  return <GenericPortalSkeleton pathname={pathname} />;
}
