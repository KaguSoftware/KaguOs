"use client";

import { usePathname } from "next/navigation";
import {
  DetailSkeleton,
  FormScreenSkeleton,
  FormSkeleton,
  ListGroupSkeleton,
  PanelSkeleton,
  ScreenSkeleton,
} from "@/components/ui/skeletons";
import { useSkeletonBack } from "@/components/ui/skeleton-back";
import {
  ADMIN_ITEM,
  ASSISTANT_ITEM,
  NAV,
  URGENT_ITEM,
  fallbackTitle,
  groupForPath,
} from "@/lib/nav-groups";
import { matches, type RouteShape } from "@/components/skeletons/types";
import { coreRoutes } from "@/components/skeletons/routes/core";
import { agreedRoutes } from "@/components/skeletons/routes/agreed";
import { adminRoutes } from "@/components/skeletons/routes/admin";
import { assistantRoutes } from "@/components/skeletons/routes/assistant";
import { commsRoutes } from "@/components/skeletons/routes/comms";
import { debugRoutes } from "@/components/skeletons/routes/debug";
import { learnRoutes } from "@/components/skeletons/routes/learn";
import { managementRoutes } from "@/components/skeletons/routes/management";
import { marketingRoutes } from "@/components/skeletons/routes/marketing";
import { testingRoutes } from "@/components/skeletons/routes/testing";
import { workRoutes } from "@/components/skeletons/routes/work";

/*
 * The team app's loading screen: ONE component behind every loading.tsx,
 * which draws the destination's shape from its pathname.
 *
 * WHY THE PATHNAME IS THE DESTINATION. A loading fallback only exists once the
 * router has committed the navigation: the new URL and the tree with the
 * fallback in it are one state update (Next's app-router keeps the pathname
 * in the same router state as the tree), so usePathname() here, and in the
 * shell around it (nav bar, tab bar, section switcher, accent scope), already
 * reads the page being loaded. Checked against a production build: the
 * fallback and the shell both render the new path in the same frame.
 *
 * WHICH FILE CATCHES A NAVIGATION. Measured on a production build: the
 * fallback shown is the DEEPEST loading.tsx on the destination's path,
 * counting from the folder where the old and new paths part (that folder's
 * own loading.tsx included, since it wraps the slot that changes). A
 * loading.tsx above that folder never shows: its boundary doesn't re-mount, so
 * with nothing closer the old screen stays frozen until the new one is ready.
 * Hence:
 * - (app)/loading.tsx covers every jump between sections (and Home);
 * - any boundary also covers the subroutes below it that have none of their
 *   own, which is why the shape is chosen here by pathname and not per file.
 *
 * To add a screen: put its shape in routes/<area>.tsx, and make sure some
 * loading.tsx renders <RouteSkeleton /> in the folder where navigations to it
 * part from their origin (in practice: one in every folder that has a
 * page.tsx or a [param]).
 */

const ROUTES: RouteShape[] = [
  ...agreedRoutes,
  ...workRoutes,
  ...debugRoutes,
  ...testingRoutes,
  ...learnRoutes,
  ...managementRoutes,
  ...marketingRoutes,
  ...commsRoutes,
  ...adminRoutes,
  ...assistantRoutes,
  ...coreRoutes,
];

export function RouteSkeleton() {
  const pathname = usePathname();
  const shape = ROUTES.find((route) => matches(route, pathname));
  return shape ? shape.render(pathname) : <GenericSkeleton pathname={pathname} />;
}

/** The hrefs a tab or the More list opens: a section's front door. */
const ROOTS = new Set([...NAV, ADMIN_ITEM, ASSISTANT_ITEM, URGENT_ITEM].map((item) => item.href));

/** An id-like segment: a uuid, a number, or any long opaque token. */
const ID = /^(?:[0-9a-f]{8}-[0-9a-f-]{27,}|\d+|[A-Za-z0-9_-]{20,})$/i;

/**
 * The backup for a screen with no registered shape, decided from the URL
 * alone:
 * - a front door (a tab, a More row): its name in the nav bar, a list;
 * - `…/new`, `…/new-thing`: a create screen (Cancel in the bar);
 * - `…/edit`: a form under a back chevron;
 * - anything deeper (an id, a sub-page of one): a detail under a back chevron.
 *
 * Whether the back chevron shows matters more than what it links to: it is
 * what hides the Build/Business switcher. Pushed screens have one, front
 * doors don't, except the ones opened from More (Learn, Admin), which go back
 * there. Where the parent isn't knowable from the URL the chevron goes back in
 * history, which is what tapping it during a load means anyway.
 */
function GenericSkeleton({ pathname }: { pathname: string }) {
  const back = useSkeletonBack();
  const segments = pathname.split("/").filter(Boolean);
  const last = segments.at(-1) ?? "";

  if (/^new(?:-|$)/.test(last)) return <FormScreenSkeleton fields={4} />;

  if (ROOTS.has(pathname) || segments.length <= 1) {
    const fromMore = groupForPath(pathname) === "more" && pathname !== "/more";
    return (
      <ScreenSkeleton phoneTitle={fallbackTitle(pathname)} description back={fromMore ? "/more" : undefined}>
        <ListGroupSkeleton rows={7} subtitle className="md:hidden" />
        <PanelSkeleton rows={8} className="max-md:hidden" />
      </ScreenSkeleton>
    );
  }

  if (last === "edit") {
    return (
      <ScreenSkeleton onBack={back} description className="max-w-xl">
        <FormSkeleton fields={4} />
      </ScreenSkeleton>
    );
  }

  return (
    <ScreenSkeleton onBack={back} description>
      <DetailSkeleton meta={ID.test(last) ? 3 : 0} />
    </ScreenSkeleton>
  );
}
