import { Activity, FileUp, KeyRound } from "lucide-react";
import { NavAction } from "@/components/shell/page-header";
import {
  FieldSkeleton,
  ListCellSkeleton,
  PanelSkeleton,
  ScreenSkeleton,
  SkeletonBlock,
  SkeletonLine,
  skeletonWidth,
} from "@/components/ui/skeletons";
import type { RouteShape } from "@/components/skeletons/types";

/**
 * Loading shapes for /admin and everything under it, drawn by RouteSkeleton
 * (../route-skeleton.tsx) from any loading boundary, including the app-wide
 * one. Each mirrors its page (named beside it); keep them in step when the
 * page's structure changes.
 */

const T13 = "text-[calc(13px*var(--text-scale,1))]";

/**
 * EmptyState's box (components/ui/empty-state.tsx): icon, title and a two-line
 * hint, centred, py-14. The chat-report queue is empty nearly every time, so
 * that is the shape its panel loads in.
 */
function EmptyStateSkeleton() {
  return (
    <div aria-hidden className="flex flex-col items-center justify-center gap-2 px-6 py-14">
      <SkeletonBlock className="size-5" />
      <SkeletonLine className="text-sm" width="w-28" />
      <span className="flex w-full max-w-sm flex-col items-center">
        <SkeletonLine className={`justify-center ${T13}`} width="w-full" />
        <SkeletonLine className={`justify-center ${T13}`} width="w-2/3" />
      </span>
    </div>
  );
}

/**
 * One UserRow (components/admin/user-row.tsx): a ListCell on a phone (colour
 * dot, name, the access line), and on desktop the dense row (dot; name, email
 * and last seen; the access summary; Manage).
 */
function UserRowSkeleton({ index }: { index: number }) {
  return (
    <div className="border-b border-line last:border-b-0">
      <div className="md:hidden">
        <ListCellSkeleton
          leading={<SkeletonBlock className="size-2.5 rounded-full" />}
          titleWidth={skeletonWidth(index)}
          subtitle
        />
      </div>
      <div aria-hidden className="flex items-center gap-3 px-4 py-2.5 max-md:hidden">
        <SkeletonBlock className="size-2 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1">
          <SkeletonLine className="text-sm" width={skeletonWidth(index)} />
          <SkeletonLine className={T13} width="w-48" />
          <SkeletonLine className="text-xs" width="w-24" />
        </div>
        <SkeletonLine className={`max-w-[45%] ${T13}`} width="w-40" />
        <span className={`inline-flex shrink-0 items-center px-2 py-1 touch:min-h-11 touch:px-3 ${T13}`}>
          <SkeletonLine width="w-16" />
        </span>
      </div>
    </div>
  );
}

/** app/(app)/admin/page.tsx */
function AdminSkeleton() {
  return (
    <ScreenSkeleton
      title="Admin"
      description="Create accounts, decide who is staff and who is a client, and control what each of them sees."
      back="/more"
      actions={
        <>
          <NavAction href="/admin/api" label="API" variant="outline" icon={<KeyRound />} />
          <NavAction href="/admin/system" label="System" variant="outline" icon={<Activity />} />
          <NavAction href="/admin/import-debug" label="Import debug sheet" variant="outline" icon={<FileUp />} />
        </>
      }
    >
      <div className="grid gap-6">
        {/* Chat reports (N): the count is data, so the title is a bar. */}
        <PanelSkeleton title>
          <EmptyStateSkeleton />
        </PanelSkeleton>
        <PanelSkeleton title>
          <div>
            {Array.from({ length: 6 }, (_, i) => (
              <UserRowSkeleton key={i} index={i} />
            ))}
          </div>
        </PanelSkeleton>
        <PanelSkeleton title>
          <div>
            {Array.from({ length: 2 }, (_, i) => (
              <UserRowSkeleton key={i} index={i + 3} />
            ))}
          </div>
        </PanelSkeleton>
        {/* CreateUserForm's top: email and name side by side from sm, the
            temp password with its hint, the role switch. */}
        <PanelSkeleton title="Add someone">
          <div aria-hidden className="space-y-4 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FieldSkeleton label="Email" />
              <FieldSkeleton label="Full name" />
            </div>
            <FieldSkeleton label="Temp password" hint />
            <FieldSkeleton label="Role" kind="segmented" />
          </div>
        </PanelSkeleton>
      </div>
    </ScreenSkeleton>
  );
}

/** app/(app)/admin/import-debug/page.tsx: the header and ImportDebug's file row. */
function ImportDebugSkeleton() {
  return (
    <ScreenSkeleton
      title="Import the old debug sheet"
      back="/admin"
      description="Export your Google Sheet as CSV (File → Download → CSV), then preview and import. Assignees match by exact name or email."
      className="max-w-2xl"
    >
      {/* FileInput (Choose file, "No file chosen"), then Preview. */}
      <div aria-hidden className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2">
          <SkeletonBlock className="h-7 w-28 touch:h-9" />
          <SkeletonLine className="text-xs" width="w-20" />
        </span>
        <SkeletonBlock className="h-7 w-24 touch:h-9" />
      </div>
    </ScreenSkeleton>
  );
}

const under = (prefix: string) => (pathname: string) =>
  pathname === prefix || pathname.startsWith(prefix + "/");

export const adminRoutes: RouteShape[] = [
  {
    match: under("/admin/api"),
    render: () => (
      <ScreenSkeleton title="API" back="/admin" description>
        <PanelSkeleton rows={4} className="max-w-3xl" />
      </ScreenSkeleton>
    ),
  },
  {
    match: under("/admin/system"),
    render: () => (
      <ScreenSkeleton title="System checks" back="/admin" description>
        <PanelSkeleton rows={6} />
      </ScreenSkeleton>
    ),
  },
  { match: under("/admin/import-debug"), render: () => <ImportDebugSkeleton /> },
  { match: under("/admin"), render: () => <AdminSkeleton /> },
];
