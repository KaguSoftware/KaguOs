import type { ReactNode } from "react";

/**
 * One screen's loading shape, picked by the destination's pathname.
 *
 * Every team-app `loading.tsx` renders the same dispatcher (RouteSkeleton,
 * route-skeleton.tsx), which walks the registered shapes and draws the first
 * that matches. That's deliberate: a loading boundary is shown for EVERY
 * navigation below its folder whose own folder has no closer boundary (e.g.
 * work/projects/[id]/loading.tsx also covers /work/projects/1/intake), and the
 * app-wide (app)/loading.tsx covers every jump between sections. Choosing the
 * shape by pathname rather than by which file caught the navigation keeps the
 * shape right in all of those cases.
 */
export type RouteShape = {
  /** Tested against the destination pathname (no query string). First match
      wins, so list specific patterns before general ones. */
  match: RegExp | ((pathname: string) => boolean);
  /** The skeleton. Components inside may use client hooks. */
  render: (pathname: string) => ReactNode;
};

export function matches(shape: RouteShape, pathname: string) {
  return typeof shape.match === "function"
    ? shape.match(pathname)
    : shape.match.test(pathname);
}
