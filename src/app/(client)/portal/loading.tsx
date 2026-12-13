import { PortalSkeleton } from "@/components/skeletons/portal-skeleton";

/**
 * The client portal's catch-all loading screen: shown the instant a portal
 * navigation starts, in the destination's shape, with no words (the portal is
 * bilingual; the real page brings its own, translated). See
 * components/skeletons/portal-skeleton.tsx.
 */
export default function Loading() {
  return <PortalSkeleton />;
}
