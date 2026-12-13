import { Users } from "lucide-react";
import {
  BadgeSkeleton,
  FormScreenSkeleton,
  PanelRowsSkeleton,
  PanelSkeleton,
  ScreenHeaderSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  skeletonWidth,
} from "@/components/ui/skeletons";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";
import {
  CheckboxRow,
  DesktopBack,
  FieldBlock,
  FieldGrid,
  InlineBar,
  PushedScreen,
  T13,
  TextareaBox,
} from "@/components/skeletons/routes/work";

/*
 * Loading shapes for /learn and everything under it, drawn by RouteSkeleton
 * (../route-skeleton.tsx) from any loading boundary, including the app-wide
 * one. Each mirrors its page (named beside it); keep them in step when the
 * page's structure changes. Shared Build helpers live in ./work.tsx.
 */

const sprintIdOf = (pathname: string) => pathname.split("/")[2] ?? "";

/** StageRail size sm (components/learn/stage-rail.tsx): dots on a line. */
function StageRailSkeleton({ stops = 4 }: { stops?: number }) {
  return (
    <span aria-hidden className="flex items-center">
      {Array.from({ length: stops }, (_, i) => (
        <span key={i} className={cn("flex items-center", i > 0 && "flex-1")}>
          {i > 0 && <span className="h-px min-w-3 flex-1 bg-line" />}
          <span className="flex size-6 items-center justify-center">
            <SkeletonBlock className="size-2 rounded-full" />
          </span>
        </span>
      ))}
    </span>
  );
}

/** A "Yours" card on the Learn page. */
function SprintCardSkeleton({ i }: { i: number }) {
  return (
    <li className="rounded-lg border border-line bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <SkeletonLine className="text-sm font-medium" width={skeletonWidth(i)} />
        <SkeletonLine className="font-mono text-xs" width="w-20" />
      </div>
      <div className="mt-3">
        <StageRailSkeleton />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
        <SkeletonLine className={T13} width="w-44" />
        <p className="ms-auto flex shrink-0 items-center gap-3 font-mono text-xs text-faint">
          <InlineBar width="w-6" />
          <span className="flex items-center gap-1">
            <Users className="size-3.5" aria-hidden />
            <InlineBar width="w-2" />
          </span>
        </p>
      </div>
    </li>
  );
}

/**
 * app/(app)/learn/page.tsx. "Open to join" and "Past" only appear when they
 * have sprints in them, so only "Yours" is drawn.
 */
function LearnSkeleton() {
  return (
    // "New sprint" (admins only) is left out of the header.
    <ScreenSkeleton
      title="Kagu Learn"
      phoneTitle="Learn"
      back="/more"
      description="Learning sprints, planned for the people who need them."
    >
      <div aria-hidden className="grid gap-10">
        <section>
          <h2 className="mb-3 font-mono text-xs uppercase tracking-wider text-faint">Yours</h2>
          <ul className="grid gap-3">
            <SprintCardSkeleton i={0} />
            <SprintCardSkeleton i={1} />
          </ul>
        </section>
      </div>
    </ScreenSkeleton>
  );
}

/** SprintComposer's section heading (components/learn/sprint-composer.tsx). */
function ComposerHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="border-t border-line pt-6">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <p className={cn("mt-0.5 text-muted", T13)}>{hint}</p>
    </div>
  );
}

/** app/(app)/learn/new/page.tsx + SprintComposer. */
function NewSprintSkeleton() {
  return (
    <FormScreenSkeleton
      title="New learning sprint"
      hint="Build the whole sprint here: participants, goals and resources included."
      wide
    >
      <div aria-hidden className="space-y-6">
        <FieldBlock label="Title" />
        <FieldGrid>
          <FieldBlock label="Starts" />
          <FieldBlock label="Ends" />
        </FieldGrid>
        <FieldBlock label="Description" rows={3} />

        <ComposerHeading title="Participants" hint="Who this sprint is planned for." />
        <div className="space-y-3">
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {Array.from({ length: 4 }, (_, i) => (
              <CheckboxRow key={i} />
            ))}
          </div>
          <SkeletonBlock className="h-7 w-24 touch:h-9" />
          <CheckboxRow label="Let anyone in Learn join this sprint themselves" />
        </div>

        <ComposerHeading title="Goals" hint="The shared checklist everyone ticks. Drag to set the order." />
        <div className="space-y-3">
          <div className="space-y-2 rounded-md border border-line bg-surface p-3">
            <TextareaBox rows={3} />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-faint">One goal per line</span>
              <SkeletonBlock className="h-7 w-24 touch:h-9" />
            </div>
          </div>
        </div>

        <ComposerHeading
          title="Resources"
          hint="Links and files people will learn from, added with the sprint."
        />
        <div className="space-y-3">
          <div className="space-y-3 rounded-md border border-line bg-surface p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <span className="block h-9 w-full animate-pulse rounded-md border border-line bg-raised touch:h-11" />
              <span className="block h-9 w-full animate-pulse rounded-md border border-line bg-raised touch:h-11" />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <SkeletonBlock className="h-7 w-28 touch:h-9" />
              <SkeletonBlock className="h-7 w-28 touch:h-9" />
            </div>
          </div>
        </div>

        {/* The submit row, pinned above the tab bar on a phone in the tab
            bar's material, as the composer draws it. */}
        <div className="border-t border-line pt-6 max-md:sticky max-md:bottom-[var(--tabbar-h)] max-md:z-10 max-md:-mx-4 max-md:border-line/70 max-md:bg-surface/80 max-md:px-4 max-md:py-3 max-md:backdrop-blur-xl max-md:backdrop-saturate-150">
          <div className="flex items-center gap-3">
            <SkeletonBlock className="h-9 w-32 touch:h-11 max-md:min-h-[50px] max-md:flex-1" />
          </div>
        </div>
      </div>
    </FormScreenSkeleton>
  );
}

/**
 * app/(app)/learn/[id]/page.tsx + SprintProgress. The milestone bar, the
 * description, the stats row, the method and proof panels all depend on how
 * the sprint is set up (or who's looking), so they're left out.
 */
function SprintSkeleton() {
  return (
    <div aria-busy="true" className="grid gap-6">
      <span role="status" className="sr-only">
        Loading
      </span>
      <div className="[&>*:last-child]:mb-0">
        <DesktopBack label="All sprints" />
        {/* Title (data, its own case), back to Learn, the dates or tagline,
            the phase pill. Edit (admins only) is left out. */}
        <ScreenHeaderSkeleton
          text
          back="/learn"
          description
          action={
            <span className="flex items-center gap-2">
              <BadgeSkeleton />
            </span>
          }
        />
        <div className="mb-6 max-w-md">
          <SkeletonLine className="font-mono text-xs" width="w-56" />
        </div>
      </div>

      <section aria-hidden className="grid gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <SkeletonLine className="text-sm" width="w-20" />
          <SkeletonLine className="font-mono text-xs" width="w-28" />
        </div>
        {[0, 1].map((i) => (
          <PanelSkeleton key={i} title rows={3} />
        ))}
      </section>

      <PanelSkeleton title="Standings" action>
        <PanelRowsSkeleton rows={3} meta={false} trailing />
      </PanelSkeleton>

      <PanelSkeleton title="Questions" rows={2} />
    </div>
  );
}

/** One panel of the sprint editor, with a form or rows inside. */
function EditorPanel({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <PanelSkeleton title={title} rows={3}>
      {children}
    </PanelSkeleton>
  );
}

/** app/(app)/learn/[id]/edit/page.tsx */
function EditSprintSkeleton({ id }: { id: string }) {
  return (
    <PushedScreen backLabel="View sprint" title="Edit sprint" back={`/learn/${id}`} description>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="grid gap-6">
          <EditorPanel title="Sprint settings">
            {/* EditSprintForm (components/learn/sprint-forms.tsx). */}
            <div className="space-y-4 p-4">
              <FieldBlock label="Title" />
              <FieldGrid>
                <FieldBlock label="Starts" />
                <FieldBlock label="Ends" />
              </FieldGrid>
              <FieldBlock label="Description" rows={3} />
              <CheckboxRow label="Let anyone in Learn join this sprint themselves" />
              <SkeletonBlock className="h-7 w-28 touch:h-9" />
            </div>
          </EditorPanel>
          <EditorPanel title="Participants" />
        </div>
        <div className="grid gap-6">
          <EditorPanel title="Goals" />
          <EditorPanel title="Stages" />
          <EditorPanel title="Resources" />
        </div>
      </div>
      <div aria-hidden className="mt-8 flex flex-wrap items-center gap-3 border-t border-line pt-6">
        <SkeletonBlock className="h-9 w-28 touch:h-11" />
        <SkeletonBlock className="h-9 w-28 touch:h-11" />
      </div>
    </PushedScreen>
  );
}

export const learnRoutes: RouteShape[] = [
  { match: /^\/learn\/?$/, render: () => <LearnSkeleton /> },
  { match: /^\/learn\/new\/?$/, render: () => <NewSprintSkeleton /> },
  { match: /^\/learn\/[^/]+\/edit\/?$/, render: (p) => <EditSprintSkeleton id={sprintIdOf(p)} /> },
  { match: /^\/learn\/[^/]+\/?$/, render: () => <SprintSkeleton /> },
];
