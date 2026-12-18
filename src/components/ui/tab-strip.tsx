"use client";

import { useLayoutEffect, useRef } from "react";
import { haptic } from "@/lib/native-bridge";
import { CURRENT_ACCENT } from "@/lib/section-accent";
import { cn } from "@/lib/utils";

export type Tab<K extends string> = { key: K; label: string };

/**
 * The section sub-navigation under a PageHeader: UPPERCASE labels (fixed words
 * — DESIGN.md's casing rule) and ONE underline in the section's accent that
 * slides to the selected tab instead of each tab carrying its own border.
 *
 * The underline is positioned from the DOM, not from state: measuring into
 * state from a layout effect would be a second render per switch. A
 * ResizeObserver re-measures when the strip reflows (fonts landing, a label
 * changing), and the first placement skips the transition so it doesn't sweep
 * in from the left edge on load. Reduced motion: it simply jumps.
 *
 * Never wider than its column: it scrolls sideways (no scrollbar) and fades its
 * edges only while it actually overflows. The selected tab is scrolled into
 * view by setting the strip's own scrollLeft — never scrollIntoView, which
 * would also scroll the page.
 */
export function TabStrip<K extends string>({
  tabs,
  active,
  onSelect,
  ariaLabel,
  className,
}: {
  tabs: Tab<K>[];
  active: K;
  onSelect: (key: K) => void;
  ariaLabel: string;
  className?: string;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const bar = barRef.current;
    if (!list || !bar) return;
    const place = () => {
      const el = list.querySelector<HTMLElement>(`[data-tab="${CSS.escape(active)}"]`);
      if (!el) return;
      bar.style.transform = `translateX(${el.offsetLeft}px)`;
      bar.style.width = `${el.offsetWidth}px`;
      bar.style.opacity = "1";
      if (!bar.dataset.ready) {
        void bar.offsetWidth; // commit the first position before enabling the slide
        bar.dataset.ready = "1";
      }
    };
    place();
    const fit = () => {
      list.toggleAttribute("data-overflow", list.scrollWidth > list.clientWidth + 1);
    };
    fit();
    const el = list.querySelector<HTMLElement>(`[data-tab="${CSS.escape(active)}"]`);
    if (el && list.scrollWidth > list.clientWidth) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      list.scrollTo({
        left: el.offsetLeft - (list.clientWidth - el.offsetWidth) / 2,
        behavior: reduce || !bar.dataset.ready ? "auto" : "smooth",
      });
    }
    const ro = new ResizeObserver(() => {
      place();
      fit();
    });
    ro.observe(list);
    return () => ro.disconnect();
  }, [active, tabs]);

  // Two boxes: the outer one draws the hairline and takes the caller's
  // margins; the inner one scrolls. A scroller clips at its padding box, so
  // the inner one reaches 4px past the tabs on every side (padding, cancelled
  // by a negative margin, so nothing moves) to leave room for the global 2px
  // focus ring, and its bottom reaches over the hairline so the underline can
  // sit ON it, as it did before the strip scrolled.
  return (
    <div className={cn("mb-5 border-b border-line", className)}>
    <div
      ref={listRef}
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "scrollbar-none relative -mx-1 -mb-1 -mt-1 flex gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain px-1 pb-1 pt-1",
        "data-[overflow]:[mask-image:linear-gradient(to_right,transparent,black_1.25rem,black_calc(100%-1.25rem),transparent)]"
      )}
    >
      {tabs.map((tab) => {
        const selected = tab.key === active;
        return (
          <button
            key={tab.key}
            data-tab={tab.key}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => {
              if (!selected) haptic("light");
              onSelect(tab.key);
            }}
            className={cn(
              "chrome pressable shrink-0 cursor-pointer whitespace-nowrap tabular-nums px-3 py-2.5 touch:min-h-11 text-[calc(12px*var(--text-scale,1))] font-medium uppercase tracking-wide transition-colors duration-150",
              selected ? "text-ink" : "text-muted hover:text-ink"
            )}
          >
            {tab.label}
          </button>
        );
      })}
      <span
        ref={barRef}
        aria-hidden
        className="pointer-events-none absolute bottom-[3px] left-0 h-0.5 w-0 rounded-full opacity-0 data-[ready]:transition-[transform,width] data-[ready]:duration-300 data-[ready]:ease-mac motion-reduce:transition-none"
        style={{ backgroundColor: CURRENT_ACCENT }}
      />
    </div>
    </div>
  );
}
