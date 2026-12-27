import { cookies } from "next/headers";
import { loadPortal, portalCounts } from "@/lib/data/portal";
import { hasPack } from "@/lib/intake";
import { PortalSidebar } from "@/components/portal/portal-sidebar";
import { ToastProvider } from "@/components/ui/toast";
import { NativeSession } from "@/components/shell/native-session";
import { PullToRefresh } from "@/components/shell/pull-to-refresh";
import { LanguageToggle } from "@/components/portal/language-toggle";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";
import { dict } from "@/lib/i18n";
import { StopLivePresence } from "@/lib/use-live-presence";
import { TEXT_SIZE_COOKIE, parseTextSize, textScaleCss } from "@/lib/text-size";
import { todayInIstanbul } from "@/lib/utils";

/**
 * The client shell — the whole surface an outsider with a login ever sees.
 *
 * ── Why this is a separate group and not a variant of the app shell ─────────
 *
 * The teammate shell (app/(app)/layout.tsx) is one long list of things a client
 * must never touch: presence, the pulse, the inbox, the section rail, the
 * command palette, the notification bell. Building the portal as that layout
 * with eight conditionals would mean every future addition to it is a client
 * leak waiting for someone to forget the ninth. A separate group inverts the
 * default: nothing reaches a client unless it is written HERE, deliberately.
 *
 * `loadPortal()` is the only door in — it opens with `requireClient()`, so a
 * member who follows a /portal link is sent to their own home rather than shown
 * an empty portal. The two shells are exclusive, in both directions.
 *
 * The database agrees independently: a client fails all four gate functions
 * (0062 §4), so even a routing mistake that landed one on a teammate page would
 * render an empty page rather than the company's data.
 *
 * ── Why the layout does a data fetch ────────────────────────────────────────
 *
 * The rail carries live counts — packs still to finish, invoices past due — and
 * those are the two reasons anybody opens this app. `loadPortal()` is wrapped in
 * React cache(), so the page below shares this exact fetch rather than paying
 * for a second one, and the number in the rail cannot disagree with the page
 * beside it.
 *
 * ── Language ───────────────────────────────────────────────────────────────
 *
 * One toggle, above the page on desktop and at the trailing edge of the phone
 * nav bar, and everything below it answers — the
 * chrome from `lib/i18n.ts`, the questions from the pack's own `*Ar` halves.
 * `dir` is set on `<html>` by the root layout rather than here, because toasts
 * and popovers portal into `document.body` and would otherwise stay
 * left-to-right on a right-to-left page. See src/app/layout.tsx.
 *
 * The rail itself is a client component, so it cannot be handed the dictionary
 * — half of it is functions. It gets a bundle of already-resolved strings; see
 * `PortalNavLabels`.
 *
 * ── Why the text scale is injected here too ────────────────────────────────
 *
 * It wasn't, and that was a real bug rather than an omission: every font size
 * in the app is written as a fraction of `--text-scale` (globals.css), the
 * `(app)` layout sets it from a cookie, and this layout set nothing — so the
 * variable fell back to 1 and a client had no way to make the text bigger. The
 * teammate with a 27" monitor could; the business owner filling in a nine
 * section form on a tablet could not. Same cookie, same server-side read, so
 * the first paint is already the right size.
 *
 * ── The phone shell ────────────────────────────────────────────────────────
 *
 * On a phone the portal is an app, not a site: a fixed nav bar on top and a
 * four-tab bar at the bottom (both drawn by PortalSidebar), and no footer. The
 * team shell's geometry variables live in the (app) layout and don't reach
 * this group, so the same names are defined here for the portal's own bars:
 *
 * - `--navbar-h`  44px row + 1px hairline + the top inset; 0px on md+.
 * - `--tabbar-h`  48px row + 1px hairline + the home-indicator inset; 0px on
 *                 md+ and while the keyboard is open (`html[data-kb-open]`,
 *                 written by the tab bar's useGlobalKeyboardInset), when the
 *                 bar is hidden.
 * - `--header-h`  the older name globals.css gives the phone's top bar, still
 *                 read by the intake form's sticky status; kept equal to
 *                 --navbar-h.
 *
 * Plain CSS on markup the server already rendered, so the first paint is
 * right. scroll-padding keeps focus and anchor scrolling clear of both bars.
 */
const PORTAL_SHELL_CSS = `
:root{--navbar-h:0px;--switcher-h:0px;--tabbar-h:0px;--header-h:var(--navbar-h)}
@media (width < 48rem){
:root{--navbar-h:calc(45px + env(safe-area-inset-top));--tabbar-h:calc(49px + env(safe-area-inset-bottom));scroll-padding-top:var(--navbar-h);scroll-padding-bottom:var(--tabbar-h)}
:root[data-kb-open]{--tabbar-h:0px}
}`;

export default async function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const portal = await loadPortal();
  const counts = portalCounts(portal, todayInIstanbul());
  const profile = portal.ctx.profile;

  const jar = await cookies();
  const locale = parseLocale(jar.get(LOCALE_COOKIE)?.value);
  const textSize = parseTextSize(jar.get(TEXT_SIZE_COOKIE)?.value);
  const t = dict(locale);
  const packed = portal.projects.filter((project) => hasPack(project.intake_pack));

  return (
    <ToastProvider dismissLabel={t.toastDismiss}>
      <style>{textScaleCss(textSize)}</style>
      <style>{PORTAL_SHELL_CSS}</style>

      <a
        href="#main"
        className="sr-only start-4 top-4 z-50 rounded-md border border-line-strong bg-raised px-3 py-2 text-[calc(14px*var(--text-scale,1))] text-ink focus-visible:not-sr-only focus-visible:fixed"
      >
        {t.skipToContent}
      </a>

      <PullToRefresh />
      {/* Native app only: signed-in signal + push token. Clients have no chat,
          so no unread badge. */}
      <NativeSession userId={portal.ctx.userId} />
      <StopLivePresence />

      <div className="flex min-h-dvh flex-col md:flex-row">
        <PortalSidebar
          labels={{
            dashboardAria: t.dashboardAria,
            portalNav: t.portalNav,
            yourAccount: t.yourAccount,
            accountAria: t.accountAria(profile.full_name || profile.email),
            signOut: t.signOut,
            back: t.accountBack,
            language: t.language,
            packsBadge: t.packsToFinish(counts.packsOpen),
            overdueBadge: t.pastDueCount(counts.overdue),
            navDashboard: t.navDashboard,
            navDashboardHint: t.navDashboardHint,
            navInputs: t.navInputs,
            navInputsHint: t.navInputsHint,
            navProgress: t.navProgress,
            navProgressHint: t.navProgressHint,
            navFinance: t.navFinance,
            navFinanceHint: t.navFinanceHint,
          }}
          name={profile.full_name}
          email={profile.email}
          locale={locale}
          inputsHref={packed.length === 1 ? `/portal/inputs/${packed[0].id}` : "/portal/inputs"}
          packsOpen={counts.packsOpen}
          overdue={counts.overdue}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          {/* The toggle sits above the page rather than in the rail's body: it
              has to be visible at every width. A client who cannot read the
              interface cannot find a language switch hidden behind a menu — it
              is the one control that has to work before any of the others
              can. On a phone it is the nav bar's trailing button instead, so
              this row (and the gap it left above the page) is desktop only. */}
          <div className="hidden justify-end px-8 pt-6 md:flex">
            <LanguageToggle current={locale} label={t.language} />
          </div>

          {/* On a phone the bars are fixed and translucent, so the column pads
              for them and for the side insets in landscape: nothing sits under
              the nav bar, the tab bar or the home indicator. When the tab bar
              hides for the keyboard, --tabbar-h is 0px and its padding goes
              with it, leaving only the home-indicator inset. One 16px phone
              gutter inside; desktop is untouched. */}
          <main
            id="main"
            tabIndex={-1}
            className="min-w-0 flex-1 focus:outline-none max-md:pb-[max(var(--tabbar-h),env(safe-area-inset-bottom))] max-md:pl-[env(safe-area-inset-left)] max-md:pr-[env(safe-area-inset-right)] max-md:pt-[var(--navbar-h)]"
          >
            <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-4 md:px-8 md:pb-10">
              {children}
            </div>
          </main>

          {/* The owner / tagline line is a website's footer; the phone app
              doesn't carry one. */}
          <footer className="hidden border-t border-line px-8 py-5 md:block">
            <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs uppercase tracking-wider text-faint rtl:font-sans rtl:normal-case rtl:tracking-normal">
              <span>{t.footerOwner}</span>
              <span>{t.footerWhat}</span>
            </div>
          </footer>
        </div>
      </div>
    </ToastProvider>
  );
}
