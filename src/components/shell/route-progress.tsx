import { CURRENT_ACCENT } from "@/lib/section-accent";

/**
 * Thin indeterminate bar pinned to the very top of the screen. It stands in
 * for a skeleton while a route streams in: a skeleton shaped for the wrong
 * page flashes a silhouette that then snaps into something else, and that
 * snap is what reads as a "page reload".
 *
 * Fixed, below the status bar / notch (safe-area aware), and it carries no
 * transform on any ancestor. The sweep animates `inset-inline-start`, so it
 * runs the right way in RTL. Under prefers-reduced-motion it is a static
 * partial bar. Keyframes live here because it's the only user.
 */
export function RouteProgress() {
  return (
    <div
      role="progressbar"
      aria-label="Loading"
      className="pointer-events-none fixed inset-x-0 z-[60] h-0.5 overflow-hidden"
      style={{ top: "env(safe-area-inset-top, 0px)" }}
    >
      <style>{`
        @keyframes route-progress-sweep {
          from { inset-inline-start: -40%; }
          to { inset-inline-start: 100%; }
        }
        .route-progress-bar { animation: route-progress-sweep 1.1s var(--ease-mac, ease-in-out) infinite; }
        @media (prefers-reduced-motion: reduce) {
          .route-progress-bar { animation: none; inset-inline-start: 0; width: 35%; }
        }
      `}</style>
      <span
        className="route-progress-bar absolute inset-y-0 w-2/5 rounded-full"
        style={{ backgroundColor: CURRENT_ACCENT }}
      />
    </div>
  );
}
