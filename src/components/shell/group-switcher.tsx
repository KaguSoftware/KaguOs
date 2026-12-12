"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
 * - every sibling is prefetched on mount, so the switch is usually a cache hit;
 * - nothing fades: the shell persists, and the previous screen stays up under
 *   the route progress bar until the next one is ready.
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
    for (const href of hrefs.split(" ")) router.prefetch(href);
  }, [hrefs, router]);

  return (
    <div
      data-group-switcher
      className="flex h-[52px] items-start px-3 pb-1.5 [[data-shell=app]:has([data-nav-back])_&]:hidden"
    >
      <Segmented
        label="Sections"
        options={items.map((item) => ({ key: item.href, label: item.label }))}
        value={pending ?? current}
        onChange={(href) => {
          setPending(href);
          router.push(href);
        }}
        className="w-full bg-bg/40 [&>button]:flex-1"
      />
    </div>
  );
}
