import Link from "next/link";
import { ArrowLeft, ChevronRight, Plus } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import {
  BadgeSkeleton,
  PanelSkeleton,
  ScreenHeaderSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  TabStripSkeleton,
  skeletonWidth,
} from "@/components/ui/skeletons";
import { CreateScreenSkeleton, T13, type FieldRow } from "@/components/skeletons/routes/management";
import { cn } from "@/lib/utils";
import type { RouteShape } from "@/components/skeletons/types";

/*
 * /comms: the workspace (its tabs are local state, so it always opens on
 * External), a contact's page, and the create and edit forms. Each shape
 * mirrors the page named beside it; keep them in step when the page's
 * structure changes.
 */

/** app/(app)/comms/page.tsx ContactGroup: a header, then the rows. */
function ContactGroupSkeleton({ title, rows }: { title: string; rows: number }) {
  const list = Array.from({ length: rows }, (_, i) => i);
  return (
    <section aria-hidden>
      <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-faint">
        {title} <SkeletonBlock className="inline-block h-[0.7em] w-5 align-middle" />
      </h2>
      {/* Phone: ListCells, the name and status pill over one line. */}
      <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface md:hidden">
        {list.map((i) => (
          <div key={i} className="chrome flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-2 text-start">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex min-w-0 items-center justify-between gap-2 text-[calc(16px*var(--text-scale,1))]">
                <SkeletonLine className="text-[calc(16px*var(--text-scale,1))]" width={skeletonWidth(i)} />
                <BadgeSkeleton width="w-12" />
              </span>
              <SkeletonLine className={T13} width="w-52" />
            </span>
            <ChevronRight aria-hidden className="size-4 shrink-0 text-faint rtl:-scale-x-100" />
          </div>
        ))}
      </div>
      {/* md+: the wide row with the last contact at the trailing edge. */}
      <div className="hidden overflow-hidden rounded-lg border border-line bg-surface md:block">
        <ul className="divide-y divide-line">
          {list.map((i) => (
            <li key={i} className="flex items-center gap-x-4 px-4 py-3">
              <div className="min-w-0 flex-1">
                <SkeletonLine className="text-sm" width={skeletonWidth(i)} />
                <SkeletonLine className="mt-0.5 text-xs" width="w-48" />
              </div>
              <div className="flex min-w-0 max-w-[16rem] flex-col items-end">
                <SkeletonLine className="justify-end text-xs" width="w-20" />
                <SkeletonLine className="justify-end text-xs" width="w-36" />
              </div>
              <BadgeSkeleton width="w-12" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** components/comms/workspace.tsx CommsWorkspace, External tab. */
function CommsSkeleton() {
  return (
    <ScreenSkeleton
      title="Kagu Comms"
      phoneTitle="Comms"
      description="Who we talk to outside, and what we said to each other inside."
      actions={<NavAction href="/comms/new" label="New contact" icon={<Plus />} />}
    >
      <TabStripSkeleton tabs={["External", "Meetings", "Notes"]} active={0} />
      <div className="grid gap-6">
        <ContactGroupSkeleton title="Leads" rows={3} />
        <ContactGroupSkeleton title="Clients" rows={3} />
      </div>
    </ScreenSkeleton>
  );
}

/** app/(app)/comms/[id]/page.tsx */
function ContactSkeleton() {
  return (
    <div aria-busy="true">
      <span role="status" className="sr-only">
        Loading
      </span>
      {/* Desktop's way back; the phone has the nav bar's chevron. */}
      <Link
        href="/comms"
        className={cn(
          "mb-4 inline-flex items-center gap-1.5 text-muted hover:text-ink max-md:in-data-[shell=app]:hidden",
          T13
        )}
      >
        <ArrowLeft className="size-3.5" aria-hidden />
        All contacts
      </Link>
      {/* Name and company are the contact's; the status picker (a 160px
          Dropdown) is the header's action. */}
      <ScreenHeaderSkeleton
        text
        back="/comms"
        description
        action={<SkeletonBlock className="h-9 w-40 touch:h-11" />}
      />

      <div aria-hidden className="grid max-w-3xl gap-6">
        {/* Kind and status pills (the owner beside them only when there is one). */}
        <div className="flex flex-wrap items-center gap-2">
          <BadgeSkeleton width="w-10" />
          <BadgeSkeleton width="w-14" />
        </div>

        <PanelSkeleton title="Details">
          <div className="p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 space-y-1">
                <SkeletonLine className="text-sm" width="w-56" />
                <SkeletonLine className="text-sm" width="w-40" />
              </div>
              <SkeletonBlock className="h-7 w-12 touch:h-9" />
            </div>
          </div>
        </PanelSkeleton>

        <PanelSkeleton title="Interactions">
          <div className="p-4">
            <ol className="space-y-3">
              {[0, 1].map((i) => (
                <li key={i} className="flex gap-3">
                  <span className="mt-0.5 size-7 shrink-0 rounded-full border border-line" />
                  <div className="min-w-0 flex-1">
                    <SkeletonLine className="text-xs" width="w-32" />
                    <SkeletonLine className="mt-0.5 text-sm" width={skeletonWidth(i + 2)} />
                  </div>
                </li>
              ))}
            </ol>
            <SkeletonBlock className="mt-2 h-7 w-32 touch:h-9" />
          </div>
        </PanelSkeleton>

        <PanelSkeleton title="Linked resources">
          <div className="p-4">
            <ul className="divide-y divide-line">
              {[0, 1].map((i) => (
                <li key={i} className="py-2">
                  <SkeletonLine className="text-sm" width={skeletonWidth(i + 4)} />
                </li>
              ))}
            </ul>
            <SkeletonBlock className="mt-2 h-7 w-24 touch:h-9" />
          </div>
        </PanelSkeleton>

        <div>
          <SkeletonBlock className="h-7 w-32 touch:h-9" />
        </div>
      </div>
    </div>
  );
}

/** components/comms/bits.tsx NewContactForm */
const CONTACT_FIELDS: FieldRow[] = [
  { label: "Name" },
  { cols: 2, fields: [{ label: "Company" }, { label: "Type" }] },
  { cols: 2, fields: [{ label: "Email" }, { label: "Phone" }] },
  { cols: 2, fields: [{ label: "Status" }, { label: "Owner", hint: "Who's handling this." }] },
  { label: "Notes", kind: "textarea", rows: 4 },
];

/** components/comms/meeting-form.tsx MeetingForm */
const MEETING_FIELDS: FieldRow[] = [
  { label: "Title" },
  { cols: 2, fields: [{ label: "Held on" }, { label: "Attendees" }] },
  { label: "Summary", hint: "The one line someone should read without opening this." },
  { label: "Notes", kind: "textarea", rows: 8 },
];

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/");

export const commsRoutes: RouteShape[] = [
  {
    match: (p) => p === "/comms/meetings/new",
    render: () => (
      <CreateScreenSkeleton
        title="Record a meeting"
        hint="What happened, who was there, and what came of it, so nobody has to reconstruct it later."
        rows={MEETING_FIELDS}
      />
    ),
  },
  {
    match: under("/comms/meetings"),
    render: () => (
      <CreateScreenSkeleton
        title="Edit meeting"
        hint="Correct the record. Everyone in Comms sees it."
        rows={MEETING_FIELDS}
      />
    ),
  },
  {
    match: (p) => p === "/comms/new",
    render: () => (
      <CreateScreenSkeleton
        title="New contact"
        hint="A lead or a client. You can add links and notes once it's created."
        rows={CONTACT_FIELDS}
      />
    ),
  },
  { match: (p) => p === "/comms", render: () => <CommsSkeleton /> },
  { match: under("/comms"), render: () => <ContactSkeleton /> },
];
