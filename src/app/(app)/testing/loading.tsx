import { RouteProgress } from "@/components/shell/route-progress";

// The board's phone layout (header in the nav bar, a scrolling tab rail, a
// chip strip) differs enough from the desktop one that no single skeleton
// matches both, so this is the thin progress bar rather than a wrong shape.
export default function TestingLoading() {
  return <RouteProgress />;
}
