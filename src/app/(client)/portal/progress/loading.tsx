import { PortalSkeleton } from "@/components/skeletons/portal-skeleton";

/**
 * The destination's shape while it loads, with no words (the portal is
 * bilingual). See components/skeletons/routes/portal.tsx.
 */
export default function Loading() {
  return <PortalSkeleton />;
}
