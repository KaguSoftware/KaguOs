import { cn } from "@/lib/utils";

/** One stop on the rail. `done` fills it; `current` rings it. */
export type RailStop = {
  id: string;
  title: string;
  done: boolean;
  current: boolean;
  capstone: boolean;
};

/**
 * A sprint's stages as a run of stops on a line: filled behind you, hollow
 * ahead. It's the progress bar, the table of contents, and the "which level am
 * I on" answer in one element — a bar says 60%, this says you cleared Landscape
 * and Access and Prompting is next.
 *
 * Server component: pure derivation from ticks that already exist. On the
 * sprint page the stops are anchor links to their stage block; on the catalogue
 * they're inert (the whole card is the link).
 */
export function StageRail({
  stops,
  href,
  className,
  size = "md",
}: {
  stops: RailStop[];
  /** When set, each stop links to `${href}#stage-${id}`. */
  href?: string;
  className?: string;
  size?: "sm" | "md";
}) {
  if (stops.length === 0) return null;

  const doneCount = stops.filter((s) => s.done).length;
  const dot = size === "sm" ? "size-2" : "size-2.5";

  const rail = (
    <ol
      className={cn("flex items-center", href && className)}
      aria-label={`Stages: ${doneCount} of ${stops.length} cleared`}
    >
      {stops.map((stop, index) => {
        // The segment behind a stop is lit when the stop before it is done —
        // the line fills as you advance, so the rail reads left-to-right.
        const litBefore = index > 0 && stops[index - 1].done;

        const mark = (
          <span
            aria-hidden
            className={cn(
              "block shrink-0 rotate-45 transition-colors duration-200 ease-mac motion-reduce:transition-none",
              dot,
              // The capstone is a diamond (rotated square); every other stage is
              // a circle. Shape carries the difference, not colour alone.
              stop.capstone ? "rounded-[2px]" : "rounded-full",
              stop.done
                ? "bg-primary"
                : stop.current
                  ? "bg-surface ring-2 ring-inset ring-primary/70"
                  : "bg-raised ring-1 ring-inset ring-line-strong"
            )}
          />
        );

        return (
          <li key={stop.id} className={cn("flex items-center", index > 0 && "flex-1")}>
            {index > 0 && (
              <span
                aria-hidden
                className={cn(
                  "h-px min-w-3 flex-1 transition-colors duration-200 ease-mac motion-reduce:transition-none",
                  litBefore ? "bg-primary/60" : "bg-line"
                )}
              />
            )}
            {href ? (
              <a
                href={`${href}#stage-${stop.id}`}
                // 44px hit area on touch around a 10px dot, without the dot moving.
                className="pressable relative flex size-6 items-center justify-center rounded-full transition-colors duration-150 hover:bg-raised touch:after:absolute touch:after:-inset-2.5 touch:after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-dim"
                title={stop.title}
              >
                <span className="sr-only">
                  {stop.title}
                  {stop.done ? ", cleared" : stop.current ? ", you're here" : ""}
                </span>
                {mark}
              </a>
            ) : (
              <span className="flex size-6 items-center justify-center" title={stop.title}>
                <span className="sr-only">
                  {stop.title}
                  {stop.done ? ", cleared" : stop.current ? ", you're here" : ""}
                </span>
                {mark}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );

  if (href) return rail;

  // Inert stops name themselves only in a hover tooltip, which touch doesn't
  // have: there the names are spelled out under the rail instead (hidden from
  // screen readers, which already read each stop's sr-only name).
  return (
    <div className={cn("min-w-0", className)}>
      {rail}
      <p aria-hidden className="mt-1.5 hidden text-xs text-faint touch:line-clamp-2">
        {stops.map((stop, index) => (
          <span key={stop.id}>
            {index > 0 && " · "}
            <span className={stop.current ? "text-muted" : undefined}>{stop.title}</span>
          </span>
        ))}
      </p>
    </div>
  );
}
