import Link from "next/link";
import { Money } from "@/components/finance/shell";
import { cn } from "@/lib/utils";

const T13 = "text-[calc(13px*var(--text-scale,1))]";
const T12 = "text-[calc(12px*var(--text-scale,1))]";

/** One headline figure. Fixed min-height so a row of tiles never jumps. */
export function Tile({
  label,
  hint,
  className,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0 rounded-lg border border-line bg-surface p-4 max-md:p-3", className)}>
      <p className={cn("text-muted", T13)}>{label}</p>
      <p className="mt-1 truncate text-xl font-semibold tabular-nums max-md:text-lg">{children}</p>
      {hint != null && <p className={cn("mt-0.5 text-faint", T12)}>{hint}</p>}
    </div>
  );
}

export type OverviewTilesProps = {
  availableCashTryMinor: number;
  bankTryMinor: number;
  reserveTryMinor: number;
  undeclaredKdvTryMinor: number;
  receivablesTryMinor: number;
  overdueTryMinor: number;
  inTryMinor: number;
  outTryMinor: number;
  profitTryMinor: number;
  avgBurnTryMinor: number;
  runwayMonths: number | null;
};

/**
 * The overview's headline: ONE number you can spend, then three that each
 * answer a single question. Hierarchy is carried by size, not by ten
 * identical boxes: the hero is the biggest thing on the page, the three
 * supporting figures share one row, and their explanations sit underneath in
 * small type for whoever wants them.
 *
 *   Available to spend   (bank − tax reserve − undeclared KDV)
 *   Owed to us           (receivables; the overdue part called out in red)
 *   This month           (profit; in and out underneath)
 *   Runway               (months; burn underneath)
 */
export function OverviewTiles(p: OverviewTilesProps) {
  return (
    <section aria-label="Headline figures" className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="grid lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="border-line p-6 max-lg:border-b lg:border-r">
          <p className={cn("text-muted", T13)}>Available to spend</p>
          <p className="mt-1 text-[calc(40px*var(--text-scale,1))] font-semibold leading-none tracking-[-0.02em] max-md:text-[calc(34px*var(--text-scale,1))]">
            <Money minor={p.availableCashTryMinor} currency="TRY" whole tone={p.availableCashTryMinor < 0 ? "expense" : "plain"} />
          </p>
          <p className={cn("mt-3 leading-relaxed text-faint [text-wrap:pretty]", T12)}>
            <Money minor={p.bankTryMinor} currency="TRY" whole /> in the bank
            {" − "}
            <Money minor={p.reserveTryMinor} currency="TRY" whole /> tax reserve
            {" − "}
            <Money minor={p.undeclaredKdvTryMinor} currency="TRY" whole /> KDV to declare.
            <br />
            An estimate for planning, not tax advice.
          </p>
        </div>

        {/* Phone: the three supporting figures share ONE row under the hero, so it
            clearly leads and all four fit on the first screen. */}
        <div className="grid grid-cols-3 lg:contents">
          <Figure label="Owed to us" border>
            <Money minor={p.receivablesTryMinor} currency="TRY" whole />
            <Sub>
              {p.overdueTryMinor > 0 ? (
                <span className="text-danger">
                  <Money minor={p.overdueTryMinor} currency="TRY" whole /> overdue
                </span>
              ) : (
                "Nothing overdue"
              )}
            </Sub>
          </Figure>
          <Figure label="This month" border>
            <Money minor={p.profitTryMinor} currency="TRY" whole tone="auto" signed />
            <Sub>
              <Money minor={p.inTryMinor} currency="TRY" whole /> in · <Money minor={p.outTryMinor} currency="TRY" whole /> out
            </Sub>
          </Figure>
          <Figure label="Runway">
            {p.runwayMonths === null ? (
              <span className="text-faint">—</span>
            ) : (
              <span className="tabular-nums">
                {p.runwayMonths.toFixed(1)} <span className="text-muted">months</span>
              </span>
            )}
            <Sub>
              {p.avgBurnTryMinor > 0 ? (
                <>
                  Burning <Money minor={p.avgBurnTryMinor} currency="TRY" whole />/month
                </>
              ) : (
                "No spending in the last 3 months"
              )}
            </Sub>
          </Figure>
        </div>
      </div>
    </section>
  );
}

function Figure({ label, border, children }: { label: string; border?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0 p-6 max-md:px-3 max-md:py-4 max-md:first:pl-6", border && "border-line border-r")}>
      <p className={cn("text-muted", T13)}>{label}</p>
      <div className="mt-1 text-[calc(22px*var(--text-scale,1))] font-semibold leading-tight tracking-[-0.01em] max-md:text-[calc(17px*var(--text-scale,1))]">
        {children}
      </div>
    </div>
  );
}

/** The one-line explanation under a supporting figure. */
function Sub({ children }: { children: React.ReactNode }) {
  return <p className={cn("mt-1.5 font-normal tracking-normal text-faint", T12)}>{children}</p>;
}

export type NeedsYouItem = { key: string; count: number; label: string; href: string; tone?: "danger" };

/**
 * "What needs me?" answered first, above every chart. Only items with a count
 * render, and the block disappears entirely when nothing needs you: a strip of
 * zeros is furniture, not an answer (the dashboard's Needs-you rule).
 */
export function NeedsYou({ items }: { items: NeedsYouItem[] }) {
  const live = items.filter((i) => i.count > 0);
  if (live.length === 0) return null;
  return (
    <section aria-label="Needs you" className="flex flex-wrap gap-2">
      {live.map((i) => (
        <Link
          key={i.key}
          href={i.href}
          className={cn(
            "chrome pressable inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 transition-colors duration-150 touch:min-h-11",
            T13,
            i.tone === "danger"
              ? "border-danger/40 bg-danger/10 text-ink hover:bg-danger/15"
              : "border-line bg-surface text-ink hover:bg-raised"
          )}
        >
          <span
            className={cn(
              "min-w-5 rounded-full px-1.5 text-center font-mono text-[calc(11px*var(--text-scale,1))] tabular-nums",
              i.tone === "danger" ? "bg-danger text-bg" : "bg-primary text-bg"
            )}
          >
            {i.count}
          </span>
          {i.label}
        </Link>
      ))}
    </section>
  );
}
