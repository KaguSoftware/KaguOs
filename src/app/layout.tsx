import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Noto_Sans_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { ServiceWorker } from "@/components/shell/service-worker";
import { ZoomLock } from "@/components/shell/zoom-lock";
import { dict } from "@/lib/i18n";
import { LOCALE_COOKIE, dirFor, parseLocale } from "@/lib/locale";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/**
 * Neither Geist face has a single Arabic glyph, so before this an Arabic
 * portal page fell through to whatever the OS happened to pick — Geeza Pro on
 * a Mac, Segoe UI on Windows, something else again on Android — and was set in
 * a different typeface from its English twin, at a different apparent size.
 *
 * The variable only PUBLISHES the family; where it actually enters the font
 * stack is decided in globals.css, behind `[dir="rtl"]`. That gate is not
 * belt-and-braces: next/font asks Google for a family and gets back @font-face
 * blocks for every subset that family publishes — latin, math and symbols
 * included — regardless of `subsets` below, which only chooses what gets
 * preloaded. Left ungated in the shared stack, Noto's symbols face would sit
 * ahead of system-ui in the always-English `(app)` shell and restyle
 * characters like → and ▲ there.
 *
 * No `weight` and no `axes`: it is a variable font, and next/font's default
 * for one is the weight axis alone. The family also carries a `wdth` axis,
 * deliberately left out — it would enlarge the file for a width nothing here
 * asks for.
 */
const notoArabic = Noto_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic"],
  // Only the Arabic portal shows it, so no other page should fetch it up front.
  preload: false,
});

/**
 * `generateMetadata` rather than a static `metadata`, for the reason the
 * dashboard's own copy of this gives: the tab title and the description are
 * chrome like everything else, and a client reading Arabic should not be left
 * with an English one. Reading the cookie here costs nothing — the layout
 * below already reads it on the same request.
 *
 * `title.template` stays Latin on purpose. It is a brand join, and "%s ·
 * KaguOs" reads correctly in both directions because the browser lays the tab
 * title out with the document's own direction.
 */
export async function generateMetadata(): Promise<Metadata> {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return {
    title: {
      default: "KaguOs",
      template: "%s · KaguOs",
    },
    description: dict(locale).appDescription,
    // iOS ignores most of the manifest; these make "Add to Home Screen" open
    // full-screen with the right name. `black-translucent` draws the page
    // under the status bar; the shell pads for it with safe-area insets.
    appleWebApp: {
      capable: true,
      title: "KaguOs",
      statusBarStyle: "black-translucent",
    },
  };
}

/**
 * There was no viewport export at all, so `interactive-widget` fell back to
 * `resizes-visual`: the LAYOUT viewport does not shrink when a phone's software
 * keyboard opens. Any full-height surface therefore drew its bottom edge behind
 * the keyboard — most visibly the chat composer, which landed roughly 300px
 * below the visible region the moment you tapped it. `dvh` does not help; it
 * tracks browser chrome, not the keyboard.
 *
 * `resizes-content` shrinks the layout viewport with the keyboard, which makes
 * every existing `100dvh` calculation correct for free.
 *
 * Page zoom is deliberately off so the app feels native rather than like a web
 * page. `maximumScale: 1` / `userScalable: false` below do it in the native
 * app's WebView and most Android browsers, but iOS Safari and home-screen web
 * apps ignore them (WCAG reflow), so zoom is actually stopped by
 * `touch-action: pan-x pan-y` on <html> (globals.css) plus ZoomLock
 * (shell/zoom-lock.tsx), which cancels Safari's pinch gesture events and
 * two-finger touchmoves on touch devices only. Desktop browser zoom still
 * works, and so does iOS's system accessibility Zoom, which sits below the
 * page. The in-app path for larger type is Account → Text size, the
 * `--text-scale` multiplier (see lib/text-size.ts).
 */
export const viewport: Viewport = {
  interactiveWidget: "resizes-content",
  // Edge-to-edge under the notch and home indicator; surfaces pad with
  // env(safe-area-inset-*) themselves.
  viewportFit: "cover",
  maximumScale: 1,
  userScalable: false,
  // `--bg` as sRGB hex (theme-color doesn't take oklch). Tints the mobile
  // browser bar and the installed app's title bar to match the page.
  themeColor: "#020403",
};

/**
 * `lang` and `dir` are decided HERE, on `<html>`, rather than on a wrapper
 * inside the client portal.
 *
 * The portal's transient surfaces — toasts, the date picker's popover, the
 * lightbox — `createPortal` into `document.body`, which is outside every
 * wrapper this app has. Setting the direction on a div inside the portal layout
 * would leave a right-to-left page whose menus and toasts still opened
 * left-to-right, which is a worse bug than not translating them at all.
 *
 * Only the client portal ever writes `kagu-locale` (the toggle exists nowhere
 * else), so a teammate's app is English and LTR regardless of what this reads.
 * The team's own view of a client's pack uses a separate content-only
 * preference — see lib/intake-lang.ts.
 */
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);

  return (
    <html
      lang={locale}
      dir={dirFor(locale)}
      className={`${geistSans.variable} ${geistMono.variable} ${notoArabic.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        {/* Real-user Core Web Vitals, reported to the Vercel dashboard. */}
        <SpeedInsights />
        <ServiceWorker />
        <ZoomLock />
      </body>
    </html>
  );
}
