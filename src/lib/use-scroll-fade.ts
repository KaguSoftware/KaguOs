import { useLayoutEffect, useRef } from "react";

/**
 * For a sideways-scrolling row of links or chips: fades the edges only while it
 * overflows (pair with `data-[overflow]:scroll-fade-x`), and keeps the current
 * item (`[aria-current]`) in view. Sets scrollLeft itself, never
 * scrollIntoView, which would also scroll the page.
 */
export function useScrollFade<T extends HTMLElement>(current: string | null) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const row = ref.current;
    if (!row) return;
    const fit = () => row.toggleAttribute("data-overflow", row.scrollWidth > row.clientWidth + 1);
    fit();
    const el = row.querySelector<HTMLElement>("[aria-current]");
    if (el && row.scrollWidth > row.clientWidth) {
      row.scrollLeft = el.offsetLeft - row.offsetLeft - (row.clientWidth - el.offsetWidth) / 2;
    }
    const ro = new ResizeObserver(fit);
    ro.observe(row);
    return () => ro.disconnect();
  }, [current]);
  return ref;
}
