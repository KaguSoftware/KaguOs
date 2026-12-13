import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { LinkPending } from "@/components/shell/route-progress";
import { CURRENT_ACCENT } from "@/lib/section-accent";
import { buttonClasses, cn, type ButtonVariant } from "@/lib/utils";

/*
 * PHONE vs DESKTOP. On desktop (md+) this is the display header it has always
 * been. On a phone, INSIDE THE TEAM SHELL, the title, the back chevron and the
 * `actions` move up into the nav bar and the big block collapses: no 34px title,
 * no rule, just the description as a small line (if there is one) and the
 * in-page `action`.
 *
 * How they reach the nav bar: the slot below is `position: fixed` over the
 * shell's nav bar (components/shell/nav-bar.tsx), which draws the bar's
 * material and hides its own fallback title whenever a slot is on the page.
 * The slot is part of the PAGE's markup, so it is in the server HTML and is
 * swapped atomically with the page on navigation: there's no store to update
 * after hydration, and the previous page's title can never linger.
 *
 * "Inside the team shell" is the `[data-shell=app]` attribute the (app) layout
 * puts around the sidebar and the content column. The client portal renders
 * this same component without it, so the portal keeps the full header on
 * every screen size.
 *
 * One h1 at a time: the slot's on a phone, the display one on desktop. The
 * other is display:none, so neither assistive tech nor `document.title`
 * tooling ever sees two.
 */
export const IN_SHELL_PHONE_HIDDEN = "max-md:in-data-[shell=app]:hidden";

export function PageHeader({
  title,
  description,
  action,
  actions,
  back,
  text,
  phoneTitle,
  phoneDescription,
  subtitle,
  titleLeading,
}: {
  title: string;
  description?: string;
  /** In-page action, right of the title on desktop and under it on a phone.
      Unchanged from before; prefer `actions` for a screen's main verb. */
  action?: React.ReactNode;
  /**
   * The screen's own verbs. On a phone they sit at the trailing end of the nav
   * bar (two at most, 44px each: pass `NavAction`s); on desktop they render in
   * the header's action slot, right of the title. See NavAction below.
   */
  actions?: React.ReactNode;
  /** Href of the parent screen. On a phone it becomes the nav bar's back
      chevron; desktop has the sidebar and shows nothing extra. */
  back?: string;
  /** The title is user-written (a project, a person, a greeting) — keep its
      case. Fixed titles ("Kagu Work", "Admin") are UPPERCASE: the casing rule
      in DESIGN.md → Typography. */
  text?: boolean;
  /** Phone nav bar only: shown there instead of `title` (Home's greeting).
      The desktop title is unaffected. */
  phoneTitle?: string;
  /** Phone, inside the team shell: `false` hides the description line there,
      a string replaces it. Omitted = `description` everywhere. Desktop (and
      the client portal) always show `description`. */
  phoneDescription?: string | false;
  /** Phone nav bar only: a small second line under the title (a DM's
      presence). The bar keeps its height: 15px title over an 11px line, both
      truncating. */
  subtitle?: React.ReactNode;
  /** Phone nav bar only: a small element beside the title (an avatar, a
      presence dot). */
  titleLeading?: React.ReactNode;
}) {
  // What the description line says on a phone in the shell.
  const phoneDesc = phoneDescription === undefined ? description : phoneDescription || undefined;
  // Nothing of the block is left on a phone without these two, so it takes
  // no room there at all (the slot is fixed, so it doesn't count).
  const phoneEmpty = !phoneDesc && !action;
  return (
    <header
      className={cn(
        "mb-8 flex flex-wrap items-end justify-between gap-4",
        phoneEmpty ? "max-md:in-data-[shell=app]:mb-0" : "max-md:in-data-[shell=app]:mb-5"
      )}
    >
      <NavSlot
        title={phoneTitle ?? title}
        back={back}
        text={text}
        subtitle={subtitle}
        titleLeading={titleLeading}
        actions={actions}
      />

      {/* Display type, StaggeredMenu-style: the title sits in its own
          mask and the section's colour shows beneath it as a short rule. It
          renders statically: no rise, wipe or fade on route or tab changes.

          The rule repeats "where am I" at the one place every page starts —
          the sidebar answers it only while you're looking at it. On a phone
          the nav bar title and the tab bar's tint answer it instead, so the
          rule goes with the title there. It sits under the title, not on it,
          so the title keeps full contrast.

          --section-accent is set per-route by SectionAccentScope, so no page
          has to pass its section down. Routes without one (/account) fall back
          to primary-dim, and the rule just looks like the app's own green. */}
      <div className={cn("min-w-0", !phoneDesc && IN_SHELL_PHONE_HIDDEN)}>
        {/* pb gives descenders room so the mask doesn't clip them. */}
        <div className={cn("overflow-hidden pb-[0.12em]", IN_SHELL_PHONE_HIDDEN)}>
          <h1 className={`${text ? "" : "uppercase "}text-[calc(34px*var(--text-scale,1))] leading-[1.02] font-semibold tracking-[-0.04em] text-balance md:text-[calc(48px*var(--text-scale,1))]`}>
            {title}
          </h1>
        </div>
        <span
          aria-hidden
          className={cn("mt-3 block h-[3px] w-12 rounded-full", IN_SHELL_PHONE_HIDDEN)}
          style={{ backgroundColor: CURRENT_ACCENT }}
        />
        {phoneDescription === undefined ? (
          description && (
            <p className="mt-3 text-sm text-muted max-md:in-data-[shell=app]:mt-0">
              {description}
            </p>
          )
        ) : (
          <>
            {description && (
              <p className={cn("mt-3 text-sm text-muted", IN_SHELL_PHONE_HIDDEN)}>
                {description}
              </p>
            )}
            {phoneDesc && (
              <p className="hidden text-sm text-muted max-md:in-data-[shell=app]:block">
                {phoneDesc}
              </p>
            )}
          </>
        )}
      </div>
      {/* With only `action`, the markup is exactly what it always was. With
          `actions`, they lead the same slot; on a phone they're up in the bar,
          so only `action` (if any) is left here. */}
      {actions ? (
        <div className={cn("flex shrink-0 items-center gap-2", !action && IN_SHELL_PHONE_HIDDEN)}>
          {/* `contents`, so a phone-only action (hidden at md) leaves no empty
              flex item, and so no stray gap, beside `action` on desktop. */}
          <div className={cn("contents", IN_SHELL_PHONE_HIDDEN)}>{actions}</div>
          {action}
        </div>
      ) : (
        action && <div className="shrink-0">{action}</div>
      )}
    </header>
  );
}

/**
 * The nav-bar slot (phone, team shell only): the screen's title, back chevron
 * and verbs, fixed over the shell's nav bar. PageHeader renders it; the
 * loading skeletons (components/ui/skeletons.tsx) render it too, so the bar
 * reads exactly the same while a screen loads as once it has arrived, and the
 * `data-nav-back` marker (which hides the section switcher, see the (app)
 * layout's SHELL_CSS) is on the page from the first frame.
 *
 * Pointer-transparent except for its buttons, so whatever the shell keeps in
 * the bar underneath stays tappable.
 */
export function NavSlot({
  title,
  back,
  onBack,
  text,
  subtitle,
  titleLeading,
  actions,
}: {
  /** Usually a string; a loading skeleton may pass a placeholder bar. */
  title: React.ReactNode;
  /** Href of the parent screen: the back chevron. */
  back?: string;
  /** A back chevron that calls this instead of linking (client callers only,
      e.g. a skeleton that can't know the parent's href). Ignored with `back`. */
  onBack?: () => void;
  text?: boolean;
  subtitle?: React.ReactNode;
  titleLeading?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const chevron = <ChevronLeft className="size-5 rtl:-scale-x-100" aria-hidden />;
  const backClasses =
    "pressable pointer-events-auto grid size-11 shrink-0 place-items-center rounded-full text-ink";
  return (
    <div
      data-nav-slot
      className="chrome pointer-events-none fixed inset-x-0 top-0 z-[21] hidden h-[calc(2.75rem+env(safe-area-inset-top))] items-center pt-[env(safe-area-inset-top)] pl-[max(0.25rem,env(safe-area-inset-left))] pr-[max(0.25rem,env(safe-area-inset-right))] max-md:in-data-[shell=app]:flex"
    >
      {back ? (
        <Link href={back} data-nav-back aria-label="Back" className={backClasses}>
          {chevron}
          <LinkPending />
        </Link>
      ) : (
        onBack && (
          <button type="button" data-nav-back aria-label="Back" onClick={onBack} className={backClasses}>
            {chevron}
          </button>
        )
      )}
      {/* Centred on the screen, clear of two 44px buttons on either side. */}
      <div className="absolute inset-x-[5.75rem] bottom-0 flex h-11 items-center justify-center">
        {subtitle || titleLeading ? (
          // Leading element beside a (possibly two-line) title, centred as
          // one group, inside the same 44px row.
          <div className="flex min-w-0 items-center gap-2">
            {titleLeading && <span className="flex shrink-0 items-center">{titleLeading}</span>}
            <div className="min-w-0 text-center">
              <h1
                className={cn(
                  "truncate font-semibold text-ink",
                  subtitle
                    ? "text-[calc(15px*var(--text-scale,1))] leading-tight"
                    : "text-[calc(16px*var(--text-scale,1))]",
                  text ? "tracking-tight" : "uppercase tracking-[0.03em]"
                )}
              >
                {title}
              </h1>
              {subtitle && (
                <p className="truncate text-[calc(11px*var(--text-scale,1))] leading-tight text-muted">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
        ) : (
          <h1
            className={cn(
              "truncate text-[calc(16px*var(--text-scale,1))] font-semibold text-ink",
              text ? "tracking-tight" : "uppercase tracking-[0.03em]"
            )}
          >
            {title}
          </h1>
        )}
      </div>
      {actions && (
        <div className="pointer-events-auto ms-auto flex shrink-0 items-center">
          {actions}
        </div>
      )}
    </div>
  );
}

/**
 * One verb for `PageHeader actions`: an icon-only 44px button in the phone's
 * nav bar, and the usual small labelled button on desktop (identical to
 * `<LinkButton>` with the same icon and label, so converting a header button
 * changes nothing on desktop).
 *
 *   <PageHeader
 *     title="Kagu Debug"
 *     actions={<NavAction href="/debug/new" label="New task" icon={<Plus />} />}
 *   />
 *
 * `icon` is an element, not a component, so Server Components can pass it.
 * `onClick` works only from a Client Component (a function can't cross the
 * server boundary); for several verbs on a phone, pass one NavAction whose
 * `onClick` opens an ActionSheet.
 *
 * It renders both shapes and lets the breakpoint pick, so the same element
 * works in the nav bar and in the desktop header without knowing which it's in.
 */
export function NavAction({
  label,
  icon,
  href,
  onClick,
  variant = "primary",
  disabled,
}: {
  /** The accessible name on a phone, the visible label on desktop. */
  label: string;
  icon: React.ReactNode;
  href?: string;
  onClick?: () => void;
  /** Desktop button style. The phone shape is always a plain icon. */
  variant?: ButtonVariant;
  disabled?: boolean;
}) {
  const phone = (
    <span className="pressable grid size-11 place-items-center rounded-full text-ink [&>svg]:size-5" aria-hidden>
      {icon}
    </span>
  );
  const desktop = (
    <span className={cn(buttonClasses(variant, "sm"), "[&>svg]:size-3.5")} aria-hidden>
      {icon}
      {label}
    </span>
  );
  const body = (
    <>
      <span className="contents md:hidden">{phone}</span>
      <span className="hidden md:contents">{desktop}</span>
    </>
  );
  // The pressed state lives on each shape (buttonClasses carries its own), so
  // a tablet doesn't dim twice.
  const classes =
    "chrome inline-flex shrink-0 rounded-md disabled:pointer-events-none disabled:opacity-50 max-md:rounded-full";
  if (href) {
    return (
      <Link href={href} aria-label={label} aria-disabled={disabled || undefined} className={classes}>
        {body}
        <LinkPending />
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} className={classes}>
      {body}
    </button>
  );
}
