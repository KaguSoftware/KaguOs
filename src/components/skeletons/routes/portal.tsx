import {
  BadgeSkeleton,
  FormSkeleton,
  PanelSkeleton,
  ScreenHeaderSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  skeletonWidth,
} from "@/components/ui/skeletons";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";

/**
 * Loading shapes for the client portal's sub-pages (/portal/inputs,
 * /portal/progress, /portal/finance, /portal/account …), drawn by
 * PortalSkeleton (../portal-skeleton.tsx) from any portal loading boundary.
 * /portal itself is PortalSkeleton's own. Each mirrors its page (named
 * beside it); keep them in step when the page's structure changes.
 *
 * The portal is bilingual (Arabic is right-to-left): no visible strings here
 * (the real page shows them translated; draw bars), `label={null}` on
 * ScreenSkeleton, and logical properties only (ms-/me-/ps-/pe-/start-/end-).
 * A page header's title and description are dictionary words, so both are
 * bars too.
 */

const T10 = "text-[calc(10px*var(--text-scale,1))] touch:text-xs";
const T11 = "text-[calc(11px*var(--text-scale,1))] touch:text-xs";
const T12 = "text-[calc(12px*var(--text-scale,1))]";
const T13 = "text-[calc(13px*var(--text-scale,1))]";
const T14 = "text-[calc(14px*var(--text-scale,1))]";

/** ProgressMeter (components/portal/progress-meter.tsx): a 4px track and its mono count. */
function MeterSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <SkeletonBlock className="h-1 min-w-0 flex-1 rounded-full" />
      <SkeletonLine className="shrink-0 font-mono text-xs" width="w-8" />
    </div>
  );
}

/** BusinessHeading (components/portal/bits.tsx): the name over a hairline, a short figure at the end. */
function BusinessHeadingSkeleton({ action = "w-24" }: { action?: string }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2.5">
      <SkeletonLine className="text-[calc(16px*var(--text-scale,1))]" width="w-40" />
      <SkeletonLine className="text-xs" width={action} />
    </div>
  );
}

/** A small mono label (Stat, the progress panels): uppercase 10px, 12px on touch. */
function MonoLabel({ width = "w-20" }: { width?: string }) {
  return <SkeletonLine className={cn("font-mono", T10)} width={width} />;
}

/* ── /portal/account ───────────────────────────────────────────────────────── */

/** TextSizeForm's four option boxes and its note. */
function TextSizeSkeleton() {
  return (
    <div className="space-y-3 p-4">
      <div className="grid grid-cols-4 gap-1.5">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="flex min-h-11 flex-col items-center gap-1 rounded-md border border-line px-2 py-3">
            <span className="flex h-7 items-end">
              <SkeletonBlock className="h-4 w-5" />
            </span>
            <SkeletonLine className={T11} width="w-8" />
          </span>
        ))}
      </div>
      <SkeletonLine className={T13} width="w-56" />
    </div>
  );
}

/**
 * app/(client)/portal/account/page.tsx: the desktop back link, the header
 * (the email is the description), then Name, Password, Text size, the phone's
 * sign-out button and Delete account. The app-settings panel only exists
 * inside the native app, so it isn't drawn.
 */
function AccountSkeleton() {
  return (
    <div aria-busy="true">
      <span aria-hidden className={cn("mb-4 hidden items-center gap-1.5 md:inline-flex", T14)}>
        <SkeletonBlock className="size-3.5" />
        <SkeletonLine width="w-24" />
      </span>
      <ScreenHeaderSkeleton description titleWidth="w-48" />
      <div aria-hidden className="grid max-w-2xl gap-6">
        <PanelSkeleton title>
          <FormSkeleton fields={1} className="space-y-4 p-4" />
        </PanelSkeleton>
        <PanelSkeleton title>
          <FormSkeleton fields={2} className="space-y-4 p-4" />
        </PanelSkeleton>
        <PanelSkeleton title>
          <TextSizeSkeleton />
        </PanelSkeleton>
        <SkeletonBlock className="h-9 w-full touch:h-11 md:hidden" />
        <PanelSkeleton title>
          <div className="space-y-4 p-4">
            <SkeletonLine className={T13} width="w-full" />
            <SkeletonBlock className="h-9 w-36 touch:h-11" />
          </div>
        </PanelSkeleton>
      </div>
    </div>
  );
}

/* ── /portal/finance ───────────────────────────────────────────────────────── */

/** Stat (components/portal/bits.tsx): mono label, a 22px figure, an optional 12px note. */
function StatSkeleton({ note = false }: { note?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-4">
      <MonoLabel />
      <SkeletonLine className="mt-2 font-mono text-[calc(22px*var(--text-scale,1))]" width="w-28" />
      {note && <SkeletonLine className={cn("mt-1.5", T12)} width="w-32" />}
    </div>
  );
}

/** One InvoiceCard (a phone): number, amount and pill; the title; the two dates. */
function InvoiceCardSkeleton({ index }: { index: number }) {
  return (
    <li className="border-b border-line/60 px-4 py-3 last:border-b-0">
      <div className="flex items-center gap-3">
        <SkeletonLine className={cn("min-w-0 flex-1 font-mono", T12)} width="w-20" />
        <SkeletonLine className="shrink-0 font-mono text-[calc(15px*var(--text-scale,1))]" width="w-20" />
        <BadgeSkeleton width="w-10" />
      </div>
      <SkeletonLine className={cn("mt-1", T14)} width={skeletonWidth(index)} />
      <div className={cn("mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5", T12)}>
        <SkeletonLine width="w-28" />
        <SkeletonLine width="w-28" />
      </div>
    </li>
  );
}

/** The desktop invoice table: five mono headings, rows of number+title, two dates, amount, pill. */
function InvoiceTableSkeleton() {
  return (
    <div className="hidden overflow-x-auto rounded-md border border-line md:block">
      <table className="w-full min-w-[38rem] border-collapse text-start">
        <thead>
          <tr className="border-b border-line bg-raised/40">
            {["w-14", "w-12", "w-10", "w-14", "w-12"].map((w, i) => (
              <th key={i} className="px-3 py-2 font-normal">
                <SkeletonLine className={cn("font-mono", T10)} width={w} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[0, 1, 2].map((i) => (
            <tr key={i} className="border-b border-line/60 last:border-b-0">
              <td className="px-3 py-2.5 align-top">
                <SkeletonLine className={cn("font-mono", T12)} width="w-20" />
                <SkeletonLine className={T13} width={skeletonWidth(i)} />
              </td>
              <td className="px-3 py-2.5 align-top">
                <SkeletonLine className={cn("font-mono", T12)} width="w-20" />
              </td>
              <td className="px-3 py-2.5 align-top">
                <SkeletonLine className={cn("font-mono", T12)} width="w-20" />
              </td>
              <td className="px-3 py-2.5 align-top">
                <SkeletonLine className={cn("font-mono", T13)} width="w-20" />
              </td>
              <td className="px-3 py-2.5 align-top">
                <BadgeSkeleton width="w-10" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * app/(client)/portal/finance/page.tsx: the header, the three account totals
 * (a fourth, the next scheduled payment, only exists when a plan is running,
 * as do the plan panels, so neither is drawn), then a business: its heading
 * and its invoices (cards on a phone, a table from md), and the closing note.
 */
function FinanceSkeleton() {
  return (
    <ScreenSkeleton label={null} description>
      <div aria-hidden>
        <div className="mb-8 grid gap-3 sm:grid-cols-3">
          <StatSkeleton note />
          <StatSkeleton />
          <StatSkeleton />
        </div>
        <section className="min-w-0">
          <BusinessHeadingSkeleton action="w-32" />
          <ul className="grid overflow-hidden rounded-md border border-line md:hidden">
            {[0, 1, 2].map((i) => (
              <InvoiceCardSkeleton key={i} index={i} />
            ))}
          </ul>
          <InvoiceTableSkeleton />
        </section>
        <div className={cn("mt-8 max-w-[70ch]", T13)}>
          <SkeletonLine width="w-full" />
          <SkeletonLine width="w-1/2" />
        </div>
      </div>
    </ScreenSkeleton>
  );
}

/* ── /portal/progress ──────────────────────────────────────────────────────── */

/** The Build / Your input pack panel: mono label, a 19px percentage, the meter, a 12px line. */
function ProgressPanelSkeleton() {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-4">
      <MonoLabel width="w-16" />
      <SkeletonLine className="mt-1.5 text-[calc(19px*var(--text-scale,1))]" width="w-12" />
      <MeterSkeleton className="mt-2" />
      <SkeletonLine className={cn("mt-2", T12)} width="w-40" />
    </div>
  );
}

/**
 * app/(client)/portal/progress/page.tsx: the header, then a business: its
 * heading, the Build and input-pack panels (side by side from sm), and the
 * plan as the rail of phases (a dot and its connector, the phase and its pill,
 * a step or two, the date line).
 */
function ProgressSkeleton() {
  return (
    <ScreenSkeleton label={null} description>
      <div aria-hidden className="grid gap-10">
        <section>
          <BusinessHeadingSkeleton action="w-20" />
          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            <ProgressPanelSkeleton />
            <ProgressPanelSkeleton />
          </div>
          <ol className="relative grid gap-0">
            {[2, 0, 2, 0].map((steps, i, all) => (
              <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
                <div className="flex flex-col items-center">
                  <SkeletonBlock className="size-4 shrink-0 rounded-full" />
                  {i < all.length - 1 && <span className="mt-1 w-px flex-1 bg-line" />}
                </div>
                <div className="min-w-0 flex-1 pb-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <SkeletonLine className={T14} width={skeletonWidth(i)} />
                    <BadgeSkeleton width="w-14" />
                  </div>
                  {steps > 0 && (
                    <div className="mt-2.5 grid gap-1.5 border-s border-line ps-3">
                      {Array.from({ length: steps }, (_, s) => (
                        <SkeletonLine key={s} className={T13} width={s ? "w-32" : "w-44"} />
                      ))}
                    </div>
                  )}
                  <SkeletonLine className={cn("mt-1 font-mono", T11)} width="w-24" />
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </ScreenSkeleton>
  );
}

/* ── /portal/inputs ────────────────────────────────────────────────────────── */

/**
 * app/(client)/portal/inputs/page.tsx (only reached with more than one pack):
 * the header and a card per business, its name, how much is filled in and
 * the meter.
 */
function InputsSkeleton() {
  return (
    <ScreenSkeleton label={null} description>
      <ul aria-hidden className="grid gap-3">
        {[0, 1].map((i) => (
          <li key={i} className="rounded-lg border border-line bg-surface p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
              <SkeletonLine className="font-mono text-xs" width="w-24" />
            </div>
            <MeterSkeleton className="mt-3" />
          </li>
        ))}
      </ul>
    </ScreenSkeleton>
  );
}

/** One rail row of the intake form: the numbered circle, the section's name, its count. */
function RailItemSkeleton({ index }: { index: number }) {
  return (
    <span className={cn("flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 touch:min-h-11", index === 0 && "bg-raised")}>
      <span className="size-5 shrink-0 rounded-full border border-line-strong touch:size-6" />
      <SkeletonLine className={cn("min-w-0 flex-1", T14)} width={skeletonWidth(index)} />
      <SkeletonLine className={cn("shrink-0 font-mono", T11)} width="w-6" />
    </span>
  );
}

/**
 * app/(client)/portal/inputs/[projectId]/page.tsx (and the old
 * /portal/project/[projectId], which redirects there): no page header, the
 * form owns one. IntakeForm (components/portal/intake-form.tsx) on its first
 * step: the status strip (name, save state, meter), the sections rail (a
 * disclosure below lg, the list from lg), the section's number, title and
 * week pill, its blurb and the pack's intro, a card of fields, and the step
 * bar (pinned above the tab bar on a phone). The switcher between businesses
 * only shows with two or more packs, so it isn't drawn.
 */
function IntakeSkeleton() {
  return (
    <div aria-busy="true">
      <div aria-hidden>
        <div className="-mx-4 mb-6 border-b border-line bg-bg/95 px-4 py-3 max-md:border-line/70 max-md:bg-surface/80 md:-mx-8 md:px-8">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <SkeletonLine className="text-[calc(16px*var(--text-scale,1))]" width="w-40" />
            <SkeletonLine className={cn("font-mono", T12)} width="w-36" />
          </div>
          <MeterSkeleton className="mt-2.5" />
        </div>

        <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
          <div>
            <div className="rounded-lg border border-line bg-surface lg:hidden">
              <div className={cn("flex min-h-11 items-center justify-between gap-3 px-4 py-3", T14)}>
                <SkeletonLine width="w-40" />
                <SkeletonLine className={cn("shrink-0 font-mono", T11)} width="w-12" />
              </div>
            </div>
            <div className="hidden lg:grid lg:gap-0.5">
              <div className="mb-1 px-2.5">
                <MonoLabel width="w-16" />
              </div>
              {Array.from({ length: 6 }, (_, i) => (
                <RailItemSkeleton key={i} index={i} />
              ))}
              <div className="my-1 border-t border-line" />
              <RailItemSkeleton index={6} />
            </div>
          </div>

          <div className="min-w-0">
            <div className="mb-5">
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <SkeletonLine className={cn("font-mono", T13)} width="w-5" />
                <SkeletonLine className="text-[calc(22px*var(--text-scale,1))]" width="w-48" />
                <span className={cn("ms-auto shrink-0 rounded-full border border-line px-2.5 py-0.5 font-mono", T11)}>
                  <SkeletonLine width="w-8" />
                </span>
              </div>
              <div className="mt-2.5 max-w-[70ch] text-[calc(15px*var(--text-scale,1))] leading-relaxed">
                <SkeletonLine width="w-full" />
                <SkeletonLine width="w-1/2" />
              </div>
              <div className={cn("mt-2.5 max-w-[70ch] leading-relaxed", T14)}>
                <SkeletonLine width="w-3/4" />
              </div>
            </div>

            <div className="grid gap-4">
              <div className="min-w-0 rounded-lg border border-line bg-surface p-5">
                <SkeletonLine className="text-[calc(17px*var(--text-scale,1))]" width="w-44" />
                <SkeletonLine className={cn("mt-2 leading-relaxed", T14)} width="w-64" />
                <FormSkeleton fields={3} submit={false} className="mt-5" />
              </div>
            </div>

            <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5 max-md:sticky max-md:bottom-[var(--tabbar-h)] max-md:z-10 max-md:-mx-4 max-md:mt-6 max-md:border-line/70 max-md:bg-surface/80 max-md:px-4 max-md:py-2 max-md:[html[data-kb-open]_&]:static">
              {/* Back is invisible on the first step but keeps its room. */}
              <span className="invisible h-9 w-20 touch:h-11" />
              <SkeletonLine className={cn("font-mono", T12)} width="w-16" />
              <SkeletonBlock className="h-9 w-24 touch:h-11" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/");

export const portalRoutes: RouteShape[] = [
  { match: under("/portal/account"), render: () => <AccountSkeleton /> },
  { match: under("/portal/finance"), render: () => <FinanceSkeleton /> },
  { match: under("/portal/progress"), render: () => <ProgressSkeleton /> },
  // A pack before the list of packs: /portal/inputs/<id> is under /portal/inputs.
  { match: /^\/portal\/(?:inputs|project)\/[^/]+/, render: () => <IntakeSkeleton /> },
  { match: under("/portal/inputs"), render: () => <InputsSkeleton /> },
];
