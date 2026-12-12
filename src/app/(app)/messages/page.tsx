import type { Metadata } from "next";
import { accentVar } from "@/lib/section-accent";

export const metadata: Metadata = { title: "Messages" };

/**
 * The right-hand pane with no thread open.
 *
 * This route used to BE the inbox. The list moved up into `layout.tsx` so it can
 * persist across thread switches, which leaves this as the desktop resting state
 * — and on mobile it is never seen at all, because `MessagesPanes` shows the list
 * in its place at this path.
 *
 * Display type rather than an empty-state card: with the pane full-bleed, a
 * small centred card read as something missing; a headline reads as a place.
 * Static: the headline, rule and line used to rise, wipe and fade in on every
 * visit, the same "page load" replay the app-wide header and route fade lost.
 */
export default function MessagesIndexPage() {
  return (
    <div className="flex min-h-0 flex-1 flex-col justify-center py-10">
      <h1 className="text-[calc(clamp(44px,6vw,88px)*var(--text-scale,1))] leading-[0.92] font-semibold uppercase tracking-[-0.05em] text-ink">
        <span className="block">Pick a</span>
        <span className="block">conversation.</span>
      </h1>
      <span
        aria-hidden
        className="mt-3 block h-[3px] w-12 rounded-full"
        style={{ backgroundColor: accentVar("messages") }}
      />
      <p className="mt-5 max-w-md text-[calc(15px*var(--text-scale,1))] text-muted">
        Choose someone on the left, or open the team room to talk to everyone at
        once. Anything you send here stays inside the team.
      </p>
    </div>
  );
}
