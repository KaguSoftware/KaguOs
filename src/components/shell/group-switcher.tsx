"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useNavPending } from "@/components/shell/route-progress";
import { Segmented } from "@/components/ui/segmented";
import { isActive, type NavItem } from "@/lib/nav-groups";

/**
 * The segmented control under the phone nav bar that moves between the
 * sections of one tab (Build: Work · Debug · Testing; Business: Management ·
 * Marketing · Comms). Rendered by the nav bar only when the tab has two or
 * more sections for this person.
 *
 * It must feel like flipping a control, not loading a page (spec §8):
 * - the selection moves on the tap, before the route has arrived (`pending`),
 *   and Segmented fires the haptic;
 * - on a phone every sibling is prefetched on mount, so the switch is usually a cache hit;
 * - nothing fades or blanks: the switcher lives in the shell, so it stays put
 *   while the content under it changes. A cache hit swaps the screen
 *   directly; otherwise the app-wide loading boundary draws the destination's
 *   skeleton at once (components/skeletons/route-skeleton.tsx), with the same
 *   nav-bar title and the same switcher height as the real screen. The push
 *   runs in a transition whose pending state lights the shell's one progress
 *   bar (route-progress.tsx) if even that takes longer than a blink.
 *
 * Its height is fixed (52px, `--switcher-h` in the (app) layout's shell CSS)
 * and accounted for in the content's top padding from the first paint, so the
 * page never jumps when it appears. On a drill-in (a page that passes
 * PageHeader `back`) it hides, and the padding follows: a pushed screen is
 * about one thing, and iOS never shows a tab's top switcher there.
 */
export function GroupSwitcher({
  pathname,
  items,
}: {
  pathname: string;
  items: NavItem[];
}) {
  const router = useRouter();
  const [navigating, startNavigation] = useTransition();
  useNavPending(navigating);
  const current = items.find((item) => isActive(pathname, item.href))?.href ?? items[0].href;

  // The optimistic selection, dropped as soon as the route catches up (or
  // moves elsewhere). Reset during render against the previous pathname, the
  // same pattern as the sidebar's sheet reset, so it never paints stale.
  const [pending, setPending] = useState<string | null>(null);
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setPending(null);
  }

  const hrefs = items.map((item) => item.href).join(" ");
  useEffect(() => {
    // Mounted but hidden on desktop, where these would be downloaded for nothing.
    if (!window.matchMedia("(width < 48rem)").matches) return;
    for (const href of hrefs.split(" ")) {
      // Testing is thousands of checks: too much to fetch on a guess.
      router.prefetch(href, href === "/testing" ? undefined : { kind: "full" });
    }
  }, [hrefs, router]);

  return (
    <div
      data-group-switcher
      className="flex h-[52px] items-start px-3 pb-1 [[data-shell=app]:has([data-nav-back])_&]:hidden"
    >
      <Segmented
        label="Sections"
        options={items.map((item) => ({ key: item.href, label: item.label }))}
        value={pending ?? current}
        onChange={(href) => {
          setPending(href);
          startNavigation(() => router.push(href));
        }}
        variant="inset"
        className="w-full [&>button]:flex-1"
      />
    </div>
  );
}
