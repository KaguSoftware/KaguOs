import { RouteProgress } from "@/components/shell/route-progress";

/**
 * Shown instantly on navigation, for the dashboard and every route below it
 * that doesn't ship its own loading.tsx (debug, testing, finance and the
 * messages thread do).
 *
 * Deliberately NOT a skeleton. This file is generic, so any skeleton here would
 * be the wrong silhouette for most pages and flash before the real one. A thin
 * top progress bar over an empty content area says "working" without
 * pretending to know the layout.
 *
 * Next 16 has no way to keep the previous screen mounted behind a segment's
 * loading.tsx (the segment swaps to its fallback), so the bar is the whole
 * indicator.
 */
export default function Loading() {
  return <RouteProgress />;
}
