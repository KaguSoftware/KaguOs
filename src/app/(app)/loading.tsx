import { RouteSkeleton } from "@/components/skeletons/route-skeleton";

/**
 * The team app's catch-all loading screen: shown the instant a navigation
 * moves between sections or to Home (and on a first load while the page
 * streams), drawn in the destination's shape. Not three generic blocks: the
 * shape comes from the pathname, and the real nav-bar title, back chevron and
 * section switcher stay correct while it shows. See
 * components/skeletons/route-skeleton.tsx.
 */
export default function Loading() {
  return <RouteSkeleton />;
}
