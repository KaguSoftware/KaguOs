import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { LinkPending } from "@/components/shell/route-progress";
import { cn } from "@/lib/utils";

/**
 * One row of an iOS-style grouped list: optional leading visual, a title with
 * an optional second line, optional trailing value and a chevron. 44px minimum
 * height so every row is a full tap target. The title is 16px (body size and
 * up, following Account → Text size) over a 13px muted second line; callers
 * don't override it. Pressing highlights the row's background only
 * (`pressable-row`), like iOS; nothing scales or dims.
 *
 * Pass `href` for navigation (a Next Link), `onClick` for an action (a button),
 * or neither for a static row. `destructive` tints the title red.
 *
 * Logical spacing throughout, and the chevron mirrors in RTL.
 */
export type ListCellProps = {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  /** Show a disclosure chevron. Defaults to true when `href` is given. */
  chevron?: boolean;
  href?: string;
  onClick?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  className?: string;
};

export function ListCell({
  title,
  subtitle,
  leading,
  trailing,
  chevron,
  href,
  onClick,
  destructive,
  disabled,
  className,
}: ListCellProps) {
  const showChevron = chevron ?? !!href;
  const interactive = !!href || !!onClick;

  const classes = cn(
    "chrome flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-2 text-start",
    interactive &&
      "pressable-row cursor-pointer transition-colors duration-150 hover:bg-raised",
    disabled && "pointer-events-none opacity-50",
    className
  );

  const body = (
    <>
      {leading != null && (
        <span className="flex shrink-0 items-center text-muted">{leading}</span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span
          className={cn(
            "min-w-0 break-words text-[calc(16px*var(--text-scale,1))]",
            destructive ? "text-danger" : "text-ink"
          )}
        >
          {title}
        </span>
        {subtitle != null && (
          <span className="min-w-0 break-words text-[calc(13px*var(--text-scale,1))] text-muted">
            {subtitle}
          </span>
        )}
      </span>
      {trailing != null && (
        <span className="flex shrink-0 items-center text-sm tabular-nums text-muted">
          {trailing}
        </span>
      )}
      {showChevron && (
        <ChevronRight
          aria-hidden
          className="size-4 shrink-0 text-faint rtl:-scale-x-100"
        />
      )}
    </>
  );

  if (href) {
    return (
      <Link href={href} aria-disabled={disabled || undefined} className={classes}>
        {body}
        <LinkPending />
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={classes}>
        {body}
      </button>
    );
  }
  return <div className={classes}>{body}</div>;
}

/**
 * The grouped-list container: a rounded surface with hairline dividers between
 * its cells and optional small header / footer text outside it.
 */
export function ListGroup({
  header,
  footer,
  className,
  children,
}: {
  header?: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn("min-w-0", className)}>
      {header != null && (
        <h3 className="chrome px-4 pb-1.5 text-xs font-medium uppercase tracking-wide text-faint">
          {header}
        </h3>
      )}
      <div className="min-w-0 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {children}
      </div>
      {footer != null && (
        <p className="px-4 pt-1.5 text-[calc(13px*var(--text-scale,1))] text-faint">
          {footer}
        </p>
      )}
    </section>
  );
}
