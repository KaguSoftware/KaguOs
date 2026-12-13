import { ChevronRight } from "lucide-react";
import { IN_SHELL_PHONE_HIDDEN, NavSlot } from "@/components/shell/page-header";
import { NavCancelButton } from "@/components/ui/skeleton-back";
import { CURRENT_ACCENT } from "@/lib/section-accent";
import { cn } from "@/lib/utils";

/*
 * THE SKELETON KIT: the blocks every `loading.tsx` is built from.
 *
 * A loading boundary replaces the page, and on a phone the page owns the nav
 * bar's title, back chevron and verbs (PageHeader's slot). So a skeleton has
 * two jobs: draw the destination's shape, and keep the bar exactly as the real
 * screen will have it. `ScreenSkeleton` does the second by rendering the real
 * NavSlot; everything else here mirrors one real component's box model so the
 * swap to content doesn't move anything.
 *
 * How the sizes stay honest: a line of text is drawn as a box `1lh` tall
 * carrying the SAME type classes as the real element (`SkeletonLine`), so its
 * height follows the font size, the line height and the text-size preference
 * (--text-scale) exactly, and a bar sits inside it where the words would be.
 * Controls, rows and tiles copy their real padding and min-heights.
 *
 * Quiet on purpose (DESIGN.md): the existing Skeleton look (a `raised` fill
 * with Tailwind's pulse), no spinner, no shimmer sweep. The global
 * reduced-motion rule in globals.css stops the pulse.
 *
 * Fixed words are drawn as text, data as bars: a group header ("Profile"),
 * a tab label or a known screen title is the same in the skeleton as on the
 * page, a person's name or a count is a bar. Pass a string to show text,
 * `true` (or nothing) for a bar.
 *
 * No hooks and no "use client" here, so a server `loading.tsx` can render any
 * of it; the one interactive bit (a back that calls router.back) lives in
 * skeleton-back.tsx.
 */

/** The pulse fill shared by every bar. */
const BAR = "block animate-pulse rounded-md bg-raised";

/** Widths that read as varied text rather than a column of equal blocks. */
const WIDTHS = ["w-40", "w-28", "w-48", "w-32", "w-36", "w-24", "w-44", "w-32"];
export function skeletonWidth(i: number) {
  return WIDTHS[i % WIDTHS.length];
}

/** A bar, for anything that isn't a line of text (a badge, an icon tile). */
export function SkeletonBlock({
  className,
  style,
}: {
  className?: string;
  style?: React.CSSProperties;
}) {
  return <span aria-hidden className={cn(BAR, className)} style={style} />;
}

/**
 * One line of text, exactly as tall as a real line set in `className`'s type
 * (`h-[1lh]`), with a bar where the words would be. Pass the real element's
 * text classes (`text-sm`, `text-[calc(16px*var(--text-scale,1))]`,
 * `leading-none` …) and margins. Padding does NOT belong here (the box is
 * border-box and exactly one line tall); wrap it instead.
 */
export function SkeletonLine({
  className,
  width = "w-32",
  barClassName,
}: {
  className?: string;
  width?: string;
  barClassName?: string;
}) {
  return (
    <span aria-hidden className={cn("flex h-[1lh] min-w-0 items-center", className)}>
      <span className={cn(BAR, "h-[0.7em] max-w-full", width, barClassName)} />
    </span>
  );
}

/** A paragraph: `lines` lines in the given type, the last one short. */
export function SkeletonLines({
  lines = 3,
  className,
  lineClassName,
}: {
  lines?: number;
  className?: string;
  /** Type classes for every line, e.g. `text-[calc(13px*var(--text-scale,1))]`. */
  lineClassName?: string;
}) {
  return (
    <span aria-hidden className={cn("block", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonLine
          key={i}
          className={lineClassName}
          width={i === lines - 1 && lines > 1 ? "w-2/3" : "w-full"}
        />
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

/** The phone bar's title while it isn't known: a bar inside the real h1. */
function NavTitleBar() {
  return (
    <>
      <span aria-hidden className={cn(BAR, "inline-block h-[0.7em] w-24 align-middle")} />
      <span className="sr-only">Loading</span>
    </>
  );
}

export type ScreenSkeletonProps = {
  /** The screen's title when it's a fixed word ("Account", "Kagu Debug"):
      shown in the phone nav bar and as the desktop display title, exactly as
      PageHeader draws it. Omit when it's data (a project's name): both become
      bars. */
  title?: string;
  /** Phone nav bar only, as PageHeader `phoneTitle` ("Debug" for "Kagu
      Debug"). Also usable without `title`: the bar says it and the desktop
      title stays a bar. */
  phoneTitle?: string;
  /** The title is user-written: keep its case (PageHeader `text`). */
  text?: boolean;
  /** Href of the parent screen, as the real page's PageHeader `back`. MUST
      match the real page: the chevron's `data-nav-back` is what hides the
      Build/Business switcher, so a mismatch shifts the screen by 52px when
      the page lands. */
  back?: string;
  /** A back chevron that calls this instead (client callers only), for a
      skeleton that knows there is a parent but not its href. */
  onBack?: () => void;
  /** The description line: a string shows it, `true` a bar, as PageHeader
      `description` (desktop, and the phone unless `phoneDescription` says
      otherwise). */
  description?: string | boolean;
  /** As PageHeader `phoneDescription`: `false` hides the line on a phone, a
      string replaces it, `true` is a bar. Omitted = `description`. */
  phoneDescription?: string | boolean;
  /** In-page action (PageHeader `action`): `true` draws a button-sized bar. */
  action?: boolean | React.ReactNode;
  /** The screen's verbs (PageHeader `actions`). Pass the real `NavAction`s:
      they need no data and work while the screen loads. */
  actions?: React.ReactNode;
  /** Desktop title bar width while `title` is unknown. */
  titleWidth?: string;
  /** Read to assistive tech while loading. `null` for none (the portal,
      whose language this can't know). */
  label?: string | null;
  /** On the wrapper: the real page's column (`mx-auto w-full max-w-xl`). */
  className?: string;
  children?: React.ReactNode;
};

/**
 * A whole screen: the header (nav bar slot on a phone, display title on
 * desktop) and whatever body you put under it. Props mirror PageHeader's, so
 * a screen's loading file passes what its page passes.
 */
export function ScreenSkeleton({ className, label = "Loading", children, ...header }: ScreenSkeletonProps) {
  return (
    <div aria-busy="true" className={className}>
      {label && (
        <span role="status" className="sr-only">
          {label}
        </span>
      )}
      <ScreenHeaderSkeleton {...header} />
      {children}
    </div>
  );
}

/** PageHeader's exact box, with bars for whatever isn't known yet. */
export function ScreenHeaderSkeleton({
  title,
  phoneTitle,
  text,
  back,
  onBack,
  description,
  phoneDescription,
  action,
  actions,
  titleWidth = "w-56",
}: Omit<ScreenSkeletonProps, "className" | "children" | "label">) {
  const phoneDesc = phoneDescription === undefined ? description : phoneDescription;
  const phoneEmpty = !phoneDesc && !action;
  const navTitle = phoneTitle ?? title;
  const actionNode =
    action === true ? <SkeletonBlock className="h-9 w-28 touch:h-11" /> : action || null;

  // `phoneOnly`: PageHeader's phone-only line, hidden until the shell's phone
  // breakpoint shows it (a <p> as block, the bar's line box as flex).
  const descText = (value: string | true, className: string, phoneOnly = false) =>
    value === true ? (
      <SkeletonLine
        className={cn("text-sm", className, phoneOnly && "hidden max-md:in-data-[shell=app]:flex")}
        width="w-72"
      />
    ) : (
      <p className={cn("text-sm text-muted", className, phoneOnly && "hidden max-md:in-data-[shell=app]:block")}>
        {value}
      </p>
    );

  return (
    <header
      className={cn(
        "mb-8 flex flex-wrap items-end justify-between gap-4",
        phoneEmpty ? "max-md:in-data-[shell=app]:mb-0" : "max-md:in-data-[shell=app]:mb-5"
      )}
    >
      <NavSlot
        title={navTitle ?? <NavTitleBar />}
        back={back}
        onBack={onBack}
        text={text}
        actions={actions}
      />
      <div className={cn("min-w-0", !phoneDesc && IN_SHELL_PHONE_HIDDEN)}>
        <div className={cn("overflow-hidden pb-[0.12em]", IN_SHELL_PHONE_HIDDEN)}>
          {title ? (
            <p
              className={`${text ? "" : "uppercase "}text-[calc(34px*var(--text-scale,1))] leading-[1.02] font-semibold tracking-[-0.04em] text-balance md:text-[calc(48px*var(--text-scale,1))]`}
            >
              {title}
            </p>
          ) : (
            <SkeletonLine
              className="text-[calc(34px*var(--text-scale,1))] leading-[1.02] md:text-[calc(48px*var(--text-scale,1))]"
              width={titleWidth}
              barClassName="h-[0.6em]"
            />
          )}
        </div>
        <span
          aria-hidden
          className={cn("mt-3 block h-[3px] w-12 rounded-full", IN_SHELL_PHONE_HIDDEN)}
          style={{ backgroundColor: CURRENT_ACCENT }}
        />
        {phoneDescription === undefined ? (
          description && descText(description, "mt-3 max-md:in-data-[shell=app]:mt-0")
        ) : (
          <>
            {description && descText(description, cn("mt-3", IN_SHELL_PHONE_HIDDEN))}
            {phoneDesc && descText(phoneDesc, "", true)}
          </>
        )}
      </div>
      {actions ? (
        <div className={cn("flex shrink-0 items-center gap-2", !actionNode && IN_SHELL_PHONE_HIDDEN)}>
          <div className={cn("contents", IN_SHELL_PHONE_HIDDEN)}>{actions}</div>
          {actionNode}
        </div>
      ) : (
        actionNode && <div className="shrink-0">{actionNode}</div>
      )}
    </header>
  );
}

// ---------------------------------------------------------------------------
// Tabs and segmented controls
// ---------------------------------------------------------------------------

/**
 * TabStrip's box (components/ui/tab-strip.tsx): the hairline, 44px touch
 * tabs, and the accent underline under the selected one. Tab labels are fixed
 * words, so pass them (`["Projects", "Ideas"]`); a number draws bars.
 */
export function TabStripSkeleton({
  tabs,
  active = 0,
  className,
}: {
  tabs: readonly string[] | number;
  active?: number;
  className?: string;
}) {
  const items = typeof tabs === "number" ? Array.from({ length: tabs }, () => null) : tabs;
  return (
    <div aria-hidden className={cn("mb-5 border-b border-line", className)}>
      <div className="relative -mx-1 -mb-1 -mt-1 flex gap-1 overflow-hidden px-1 pb-1 pt-1">
        {items.map((label, i) => (
          <span
            key={i}
            className={cn(
              "chrome relative flex shrink-0 items-center whitespace-nowrap px-3 py-2.5 touch:min-h-11 text-[calc(12px*var(--text-scale,1))] font-medium uppercase tracking-wide",
              i === active ? "text-ink" : "text-muted"
            )}
          >
            {label ?? (
              <span className="flex h-[1lh] items-center">
                <span className={cn(BAR, "h-[0.7em]", i % 2 ? "w-16" : "w-12")} />
              </span>
            )}
            {i === active && (
              <span
                className="absolute inset-x-0 -bottom-px h-0.5 rounded-full"
                style={{ backgroundColor: CURRENT_ACCENT }}
              />
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Segmented's default (bordered) box. Options are fixed words; pass them. */
export function SegmentedSkeleton({
  options,
  active = 0,
  size = "md",
  className,
}: {
  options: readonly string[] | number;
  active?: number;
  size?: "sm" | "md";
  className?: string;
}) {
  const items = typeof options === "number" ? Array.from({ length: options }, () => null) : options;
  return (
    <span
      aria-hidden
      className={cn("flex w-fit shrink-0 overflow-hidden rounded-md border border-line", className)}
    >
      {items.map((label, i) => (
        <span
          key={i}
          className={cn(
            "chrome flex items-center touch:min-h-11",
            size === "sm"
              ? "px-2.5 py-1 text-[calc(12px*var(--text-scale,1))]"
              : "px-3 py-1.5 text-[calc(13px*var(--text-scale,1))]",
            i === active ? "bg-raised font-medium text-ink" : "text-faint"
          )}
        >
          {label ?? (
            <span className="flex h-[1lh] items-center">
              <span className={cn(BAR, "h-[0.7em] w-10")} />
            </span>
          )}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Grouped lists (ListGroup / ListCell)
// ---------------------------------------------------------------------------

export type ListCellSkeletonProps = {
  /** A fixed row title ("Search") as text; omit for a bar. */
  title?: string;
  titleWidth?: string;
  /** Second line: `true` a bar, a string text. */
  subtitle?: boolean | string;
  /** "tile": a section's 28px rounded icon tile; "avatar": a 28px circle; or
      any element (a real icon). */
  leading?: "tile" | "avatar" | React.ReactNode;
  /** Trailing value: `true` a short bar, or an element. */
  trailing?: boolean | React.ReactNode;
  /** The disclosure chevron. Default true, like a ListCell with an href. */
  chevron?: boolean;
};

/** One ListCell: 44px minimum, 16px title over a 13px line, same gutters. */
export function ListCellSkeleton({
  title,
  titleWidth = "w-36",
  subtitle,
  leading,
  trailing,
  chevron = true,
}: ListCellSkeletonProps) {
  const lead =
    leading === "tile" ? (
      <SkeletonBlock className="size-7 rounded-md" />
    ) : leading === "avatar" ? (
      <SkeletonBlock className="size-7 rounded-full" />
    ) : (
      leading
    );
  return (
    <div aria-hidden className="chrome flex min-h-11 w-full min-w-0 items-center gap-3 px-4 py-2 text-start">
      {lead != null && lead !== false && (
        <span className="flex shrink-0 items-center text-muted">{lead}</span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        {title ? (
          <span className="min-w-0 text-[calc(16px*var(--text-scale,1))] text-ink">{title}</span>
        ) : (
          <SkeletonLine className="text-[calc(16px*var(--text-scale,1))]" width={titleWidth} />
        )}
        {subtitle &&
          (subtitle === true ? (
            <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-48" />
          ) : (
            <span className="min-w-0 text-[calc(13px*var(--text-scale,1))] text-muted">{subtitle}</span>
          ))}
      </span>
      {trailing != null && trailing !== false && (
        <span className="flex shrink-0 items-center text-sm text-muted">
          {trailing === true ? <SkeletonLine className="text-sm" width="w-12" /> : trailing}
        </span>
      )}
      {chevron && <ChevronRight aria-hidden className="size-4 shrink-0 text-faint rtl:-scale-x-100" />}
    </div>
  );
}

/**
 * ListGroup's box: the small uppercase header outside, the rounded surface
 * with hairlines between rows, the footer line. Either `rows` uniform rows
 * (the ListCellSkeleton props apply to each, widths vary) or your own
 * `children` (ListCellSkeletons, or a custom block).
 */
export function ListGroupSkeleton({
  header,
  footer,
  rows = 3,
  className,
  children,
  ...cell
}: {
  /** A fixed header ("Profile") as text, `true` for a bar. */
  header?: string | boolean;
  footer?: boolean;
  rows?: number;
  className?: string;
  children?: React.ReactNode;
} & Omit<ListCellSkeletonProps, "title" | "titleWidth">) {
  return (
    <section aria-hidden className={cn("min-w-0", className)}>
      {header &&
        (header === true ? (
          <div className="px-4 pb-1.5">
            <SkeletonLine className="text-xs" width="w-20" />
          </div>
        ) : (
          <h3 className="chrome px-4 pb-1.5 text-xs font-medium uppercase tracking-wide text-faint">
            {header}
          </h3>
        ))}
      <div className="min-w-0 divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {children ??
          Array.from({ length: rows }, (_, i) => (
            <ListCellSkeleton key={i} titleWidth={skeletonWidth(i)} {...cell} />
          ))}
      </div>
      {footer && (
        <div className="px-4 pt-1.5">
          <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-56" />
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Panels, sections, rows
// ---------------------------------------------------------------------------

/**
 * Divided rows inside a panel: the desktop list/table shape (13px title over
 * a 12px meta line, px-4 py-2.5 like the activity feed and the boards).
 */
export function PanelRowsSkeleton({
  rows = 4,
  meta = true,
  leading = false,
  trailing = false,
}: {
  rows?: number;
  /** The second (meta) line. */
  meta?: boolean;
  /** A 24px icon box before the text, like the activity feed. */
  leading?: boolean;
  /** A short value at the trailing edge (a date, an amount). */
  trailing?: boolean;
}) {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex items-start gap-3 px-4 py-2.5 touch:min-h-11">
          {leading && <SkeletonBlock className="mt-0.5 size-6 shrink-0" />}
          <span className="min-w-0 flex-1">
            <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width={skeletonWidth(i)} />
            {meta && <SkeletonLine className="mt-0.5 text-xs" width="w-24" />}
          </span>
          {trailing && <SkeletonLine className="shrink-0 text-xs" width="w-14" />}
        </li>
      ))}
    </ul>
  );
}

/**
 * Panel (+ its header). `heading="panel"` is PanelHeader (14px title, py-3);
 * `heading="section"` is the dashboard's section header (18px, py-2.5:
 * Reminders, Recent activity). The body defaults to PanelRowsSkeleton.
 */
export function PanelSkeleton({
  title,
  heading = "panel",
  summary,
  action,
  rows = 3,
  className,
  children,
}: {
  /** A fixed title as text, `true` for a bar, omit for no header. */
  title?: string | boolean;
  heading?: "panel" | "section";
  /** PanelHeader's quiet one-liner beside the title. */
  summary?: boolean;
  /** Something at the header's trailing edge (a count, a small button). */
  action?: boolean;
  rows?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  const panelTitle =
    title === true ? (
      <SkeletonLine className="text-sm" width="w-24" />
    ) : (
      <h2 className="min-w-0 text-sm font-semibold text-ink">{title}</h2>
    );
  const sectionTitle =
    title === true ? (
      <SkeletonLine className="text-[calc(18px*var(--text-scale,1))]" width="w-28" />
    ) : (
      <h2 className="text-[calc(18px*var(--text-scale,1))] font-semibold tracking-tight">{title}</h2>
    );
  return (
    <section aria-hidden className={cn("min-w-0 rounded-lg border border-line bg-surface", className)}>
      {title &&
        (heading === "panel" ? (
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div className="flex min-w-0 flex-col gap-0.5 md:flex-row md:items-baseline md:gap-3">
              {panelTitle}
              {summary && <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-32" />}
            </div>
            {action && <SkeletonBlock className="h-7 w-16 shrink-0 touch:h-9" />}
          </header>
        ) : (
          <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5">
            {sectionTitle}
            {action && <SkeletonLine className="text-xs" width="w-12" />}
          </header>
        ))}
      {children ?? <PanelRowsSkeleton rows={rows} />}
    </section>
  );
}

/**
 * A titled block inside a page: the 18px section heading (DESIGN.md's step
 * between the display title and the body) and a body, a panel by default.
 */
export function SectionSkeleton({
  title,
  rows = 3,
  className,
  children,
}: {
  title?: string | boolean;
  rows?: number;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <section aria-hidden className={className}>
      {title === undefined || title === true ? (
        <SkeletonLine className="mb-3 text-[calc(18px*var(--text-scale,1))]" width="w-32" />
      ) : (
        title && (
          <h2 className="mb-3 text-[calc(18px*var(--text-scale,1))] font-semibold tracking-tight text-ink">
            {title}
          </h2>
        )
      )}
      {children ?? <PanelSkeleton rows={rows} />}
    </section>
  );
}

/** A Badge's box (state pill): 22px, rounded-full. */
export function BadgeSkeleton({ width = "w-12" }: { width?: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center rounded-full border border-line px-2 py-px text-xs"
    >
      <span className="flex h-[1lh] items-center">
        <span className={cn(BAR, "h-[0.7em]", width)} />
      </span>
    </span>
  );
}

/**
 * A chip (the dashboard's quick actions and "needs you" counts, filter
 * chips): 13px, px-3 py-1.5, 44px on touch.
 */
export function ChipSkeleton({ width = "w-20" }: { width?: string }) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center rounded-md border border-line bg-surface px-3 py-1.5 touch:min-h-11 touch:px-3.5 text-[calc(13px*var(--text-scale,1))]"
    >
      <span className="flex h-[1lh] items-center">
        <span className={cn(BAR, "h-[0.7em]", width)} />
      </span>
    </span>
  );
}

/** A row of chips; on a phone it runs edge to edge like the real rows. */
export function ChipRowSkeleton({
  count = 3,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "flex flex-wrap items-center gap-2 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-hidden max-md:px-4",
        className
      )}
    >
      {Array.from({ length: count }, (_, i) => (
        <ChipSkeleton key={i} width={i % 2 ? "w-16" : "w-24"} />
      ))}
    </div>
  );
}

/**
 * Stat tiles: the dashboard's figures row (a hairline grid, 2 columns on a
 * phone, 3 from sm, one per tile from lg). Each tile: an 11px label, then
 * `figures` mono figures (28px, 34px from lg) with their small labels.
 */
export function StatTilesSkeleton({
  count = 4,
  figures = 2,
  className,
}: {
  count?: number;
  figures?: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3 lg:grid-cols-[repeat(var(--stat-cols),minmax(0,1fr))]",
        className
      )}
      style={{ "--stat-cols": Math.min(count, 6) } as React.CSSProperties}
    >
      {Array.from({ length: count }, (_, i) => (
        <div
          key={i}
          className={cn(
            "relative bg-surface p-4 md:p-5",
            // The same remainder rule as the dashboard, so a short last row
            // never leaves a hole.
            count % 2 === 1 && i === 0 && "col-span-2 sm:col-span-1",
            count % 3 === 1 && i === 0 && "sm:col-span-3 lg:col-span-1",
            count % 3 === 2 && i === 0 && "sm:col-span-2 lg:col-span-1"
          )}
        >
          <SkeletonLine className="text-[calc(11px*var(--text-scale,1))] touch:text-xs" width="w-16" />
          <span className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-3">
            {Array.from({ length: figures }, (_, f) => (
              <span key={f} className="flex flex-col">
                <SkeletonLine
                  className="font-mono text-[calc(28px*var(--text-scale,1))] leading-none lg:text-[calc(34px*var(--text-scale,1))]"
                  width="w-10"
                />
                <SkeletonLine className="mt-1 text-[calc(11px*var(--text-scale,1))] touch:text-xs" width="w-12" />
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

export type FieldSkeletonProps = {
  /** The field's label: fixed words, so text; omit for a bar. */
  label?: string;
  /** "input" / "select" / "date": a 36px control (44px on touch);
      "textarea": 80px (96px on touch); "segmented": a 3-option group. */
  kind?: "input" | "select" | "date" | "textarea" | "segmented";
  hint?: boolean;
};

/** Field (label + control + hint), with Input's box for the control. */
export function FieldSkeleton({ label, kind = "input", hint }: FieldSkeletonProps) {
  return (
    <div aria-hidden className="space-y-1.5">
      {label ? (
        <span className="block text-[calc(13px*var(--text-scale,1))] font-medium text-muted">{label}</span>
      ) : (
        <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-20" />
      )}
      {kind === "segmented" ? (
        <SegmentedSkeleton options={3} />
      ) : kind === "textarea" ? (
        // A <textarea> is inline-block and sits on its line's baseline, which
        // leaves a few px under it; an inline-block here leaves the same gap.
        <span className="block">
          <span className="inline-block h-20 w-full animate-pulse rounded-md border border-line bg-raised touch:h-24" />
        </span>
      ) : (
        <span className="block h-9 w-full animate-pulse rounded-md border border-line bg-raised touch:h-11" />
      )}
      {hint && <SkeletonLine className="text-[calc(13px*var(--text-scale,1))]" width="w-48" />}
    </div>
  );
}

/**
 * CreateForm's body: fields 20px apart and the submit row. `pinned` copies
 * CreateForm inside a CreatePage: on a phone the row sticks to the bottom
 * above the tab bar with a full-width 50px button (FormScreenSkeleton sets
 * it).
 */
export function FormSkeleton({
  fields = 4,
  submit = true,
  pinned = false,
  className,
}: {
  /** A count of plain inputs, or each field's shape. */
  fields?: number | FieldSkeletonProps[];
  submit?: boolean;
  pinned?: boolean;
  className?: string;
}) {
  const list = typeof fields === "number" ? Array.from({ length: fields }, () => ({})) : fields;
  return (
    <div aria-hidden className={cn("space-y-5", className)}>
      {list.map((field, i) => (
        <FieldSkeleton key={i} {...field} />
      ))}
      {submit && (
        <div
          className={cn(
            pinned &&
              "max-md:sticky max-md:bottom-[var(--tabbar-h)] max-md:z-10 max-md:-mx-4 max-md:bg-bg max-md:px-4 max-md:pb-3 max-md:pt-3"
          )}
        >
          <div className="flex items-center gap-3">
            <SkeletonBlock
              className={cn("h-9 w-32 touch:h-11", pinned && "max-md:min-h-[50px] max-md:flex-1")}
            />
          </div>
        </div>
      )}
    </div>
  );
}

const CREATE_PHONE_HIDDEN = "max-md:in-data-[shell=app]:hidden";

/**
 * A create screen (CreatePage, components/ui/create.tsx): on a phone the
 * nav bar carries Cancel and the title, and the submit button pins to the
 * bottom; on desktop the 30/40px title, its accent rule, the hint and the
 * close button. The title of a create screen is always a fixed phrase ("New
 * task"), so pass it. Body: `fields` for FormSkeleton, or your own children.
 */
export function FormScreenSkeleton({
  title,
  hint,
  wide = false,
  closeLabel = "Cancel",
  fields,
  submit = true,
  children,
}: {
  title?: string;
  /** CreatePage `hint`: a string shows it, `true` a bar. */
  hint?: string | boolean;
  wide?: boolean;
  closeLabel?: string;
  fields?: number | FieldSkeletonProps[];
  submit?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div aria-busy="true" className={cn("mx-auto", wide ? "max-w-2xl" : "max-w-xl")}>
      <span role="status" className="sr-only">
        Loading
      </span>
      {/* CreatePage's nav-bar slot, element for element. */}
      <div
        data-nav-slot
        className="chrome pointer-events-none fixed inset-x-0 top-0 z-[21] hidden h-[calc(2.75rem+env(safe-area-inset-top))] items-center pt-[env(safe-area-inset-top)] pl-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] max-md:in-data-[shell=app]:flex"
      >
        <NavCancelButton label={closeLabel} />
        <div className="pointer-events-none absolute inset-x-[5.75rem] bottom-0 flex h-11 items-center justify-center">
          <h1 className="truncate text-[calc(16px*var(--text-scale,1))] font-semibold tracking-tight text-ink">
            {title ?? <NavTitleBar />}
          </h1>
        </div>
      </div>
      <div
        className={cn(
          "mb-8 flex items-start justify-between gap-3",
          hint ? "max-md:in-data-[shell=app]:mb-5" : "max-md:in-data-[shell=app]:mb-0"
        )}
      >
        <div className={cn("min-w-0", !hint && CREATE_PHONE_HIDDEN)}>
          <div className={CREATE_PHONE_HIDDEN}>
            <div className="text-[calc(30px*var(--text-scale,1))] leading-[1.02] font-semibold tracking-[-0.04em] md:text-[calc(40px*var(--text-scale,1))]">
              {/* RiseText's mask box, without the rise. */}
              <span className="block overflow-hidden pb-[0.08em]">
                {title ? <span className="block">{title}</span> : <SkeletonLine width="w-56" />}
              </span>
            </div>
            <span
              aria-hidden
              className="mt-3 block h-[3px] w-12 rounded-full"
              style={{ backgroundColor: CURRENT_ACCENT }}
            />
          </div>
          {hint &&
            (hint === true ? (
              <SkeletonLine className="mt-3 text-sm max-md:in-data-[shell=app]:mt-0" width="w-72" />
            ) : (
              <p className="mt-3 text-sm text-muted max-md:in-data-[shell=app]:mt-0">{hint}</p>
            ))}
        </div>
        <SkeletonBlock className={cn("h-7 w-9 shrink-0 touch:h-9", CREATE_PHONE_HIDDEN)} />
      </div>
      {children ?? <FormSkeleton fields={fields} submit={submit} pinned />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

/**
 * A detail screen's body (put it under a ScreenSkeleton that carries the
 * title and `back`): a row of state pills / meta, then `sections` titled
 * blocks.
 */
export function DetailSkeleton({
  meta = 3,
  sections = 2,
  rows = 3,
  className,
}: {
  /** Pills in the meta row; 0 for none. */
  meta?: number;
  sections?: number;
  rows?: number;
  className?: string;
}) {
  return (
    <div aria-hidden className={cn("space-y-8", className)}>
      {meta > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {Array.from({ length: meta }, (_, i) => (
            <BadgeSkeleton key={i} width={i % 2 ? "w-10" : "w-14"} />
          ))}
        </div>
      )}
      {Array.from({ length: sections }, (_, i) => (
        <SectionSkeleton key={i} rows={rows} />
      ))}
    </div>
  );
}
