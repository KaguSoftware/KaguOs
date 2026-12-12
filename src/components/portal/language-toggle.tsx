"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Segmented } from "@/components/ui/segmented";
import { haptic } from "@/lib/native-bridge";
import { cn } from "@/lib/utils";
import {
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALES,
  dirFor,
  type Locale,
} from "@/lib/locale";

/**
 * The portal's language switch.
 *
 * ── Why it refreshes the route instead of swapping strings on the client ────
 *
 * The pack's questions are chosen on the SERVER (the layout and the page read
 * the cookie and pass a locale down), so the new language has to come from a
 * server render. `router.refresh()` re-runs those components with the new
 * cookie and keeps the form's local state — the answers being typed — intact,
 * which a full navigation would throw away.
 *
 * ── Why `<html dir>` is written from an effect ─────────────────────────────
 *
 * ⚠️ Measured, not assumed: **`router.refresh()` does not patch attributes on
 * `<html>`.** The refreshed RSC payload delivers the Arabic text, but `dir` and
 * `lang` keep whatever the last full document load set — so a portal that
 * relied on the root layout alone would show Arabic text in a left-to-right
 * page until something forced a hard navigation. Something has to write the
 * attribute from the client.
 *
 * Doing it in the click handler is the obvious version and is wrong: the
 * attribute lands immediately while the text arrives a round-trip later, so the
 * page spends that window mirrored but still in English — which looks like a
 * bug rather than like loading. Keying the write to `current` instead means the
 * direction turns at exactly the moment the new words commit, because `current`
 * is the SERVER's locale and only changes when the refreshed render lands.
 *
 * It also self-heals: on first mount it reconciles `<html>` with the cookie the
 * server actually read, whatever any previous page left behind.
 *
 * `useTransition` keeps the toggle responsive and disables it while the refresh
 * is in flight, so a double-click can't queue two renders.
 */
/**
 * The state and the side effects every language control shares: the
 * highlighted choice while the refresh is in flight, and the `<html dir>`
 * write keyed to the server's locale (see above). Both controls below are
 * just presentations of it; mounting both on one page is fine, the effect is
 * idempotent.
 */
function useLocaleChoice(current: Locale) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // What the user just pressed, shown only while the refresh is in flight so
  // the segment highlights on click rather than one round-trip later. Once the
  // server answers, `current` is the truth again — deriving the displayed value
  // this way means there is no second copy of the locale to fall out of sync.
  const [choice, setChoice] = useState<Locale | null>(null);
  const value = pending && choice ? choice : current;

  useEffect(() => {
    const root = document.documentElement;
    const dir = dirFor(current);
    if (root.getAttribute("dir") !== dir) root.setAttribute("dir", dir);
    if (root.getAttribute("lang") !== current) root.setAttribute("lang", current);
  }, [current]);

  const choose = useCallback(
    (next: Locale) => {
      setChoice(next);
      document.cookie = `${LOCALE_COOKIE}=${next}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax`;
      startTransition(() => router.refresh());
    },
    [router]
  );

  return { value, pending, choose };
}

export function LanguageToggle({
  current,
  label,
}: {
  current: Locale;
  label: string;
}) {
  const { value, pending, choose } = useLocaleChoice(current);

  return (
    <Segmented
      options={LOCALES.map((l) => ({ key: l.key, label: l.label, short: l.short }))}
      value={value}
      onChange={choose}
      label={label}
      size="sm"
      disabled={pending}
    />
  );
}

/**
 * The phone's version: one 44px button at the trailing edge of the portal's
 * nav bar that switches to the OTHER language, showing that language's own
 * mark ("ع" while reading English, "EN" while reading Arabic). With two
 * locales a two-segment control is one choice spelled twice, and it would not
 * fit beside a centred title. The mark is written in the target script on
 * purpose: a reader who can't read the current interface can still recognise
 * their own alphabet.
 */
export function LanguageSwitch({
  current,
  label,
  className,
}: {
  current: Locale;
  /** "Language", in the current interface language. */
  label: string;
  className?: string;
}) {
  const { value, pending, choose } = useLocaleChoice(current);
  const target = LOCALES.find((l) => l.key !== value) ?? LOCALES[0];

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        haptic("light");
        choose(target.key);
      }}
      aria-label={`${label}: ${target.label}`}
      className={cn(
        "chrome pressable grid size-11 shrink-0 place-items-center rounded-full text-ink disabled:opacity-50",
        className
      )}
    >
      <span
        lang={target.key}
        className="min-w-7 rounded-md border border-line-strong px-1.5 py-0.5 text-center text-[calc(13px*var(--text-scale,1))] font-medium leading-tight"
      >
        {target.short}
      </span>
    </button>
  );
}
