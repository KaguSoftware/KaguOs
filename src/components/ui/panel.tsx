import { cn } from "@/lib/utils";

export function Panel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    // min-w-0: panels are laid out as grid/flex items, whose automatic minimum
    // is their content. Without it a single long unbreakable line inside — a
    // truncating status, a URL, a wide table — widens the panel past its column
    // and takes the page's whole layout with it, which reads as a phone bug
    // rather than as the one long word that caused it.
    <section
      className={cn("min-w-0 rounded-lg border border-line bg-surface", className)}
    >
      {children}
    </section>
  );
}

export function PanelHeader({
  title,
  summary,
  action,
  className,
}: {
  title: React.ReactNode;
  /** Quiet one-liner beside the title on desktop, stacked under it on phone. */
  summary?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "flex items-center justify-between gap-3 border-b border-line px-4 py-3",
        className
      )}
    >
      {/* min-w-0 so a long title wraps/truncates instead of pushing the actions
          off-screen; the summary drops under the title below md so it stops
          squeezing it word by word. */}
      <div className="flex min-w-0 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-3">
        <h2 className="min-w-0 text-sm font-semibold text-ink">{title}</h2>
        {summary != null && (
          <div className="min-w-0 text-[calc(13px*var(--text-scale,1))] text-faint">
            {summary}
          </div>
        )}
      </div>
      {action != null && <div className="shrink-0">{action}</div>}
    </header>
  );
}
