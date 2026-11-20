import Link from "next/link";
import { clsx } from "clsx";
import { dict } from "@/lib/i18n";
import type { LegalKey } from "@/lib/legal";
import type { Locale } from "@/lib/locale";

const LINKS: { key: LegalKey; href: string; label: "legalPrivacy" | "legalTerms" | "legalSupport" | "legalDeleteAccount" }[] = [
  { key: "privacy", href: "/privacy", label: "legalPrivacy" },
  { key: "terms", href: "/terms", label: "legalTerms" },
  { key: "support", href: "/support", label: "legalSupport" },
  { key: "deleteAccount", href: "/delete-account", label: "legalDeleteAccount" },
];

/**
 * The row of legal/support links. Used on the legal pages themselves, under
 * the login form, on both account pages and in the phone menus — the stores
 * expect the privacy policy to be reachable from inside the app.
 *
 * Server-renderable and string-free at the call site: pass the locale (team
 * surfaces are always "en").
 */
export function LegalLinks({
  locale,
  current,
  className,
}: {
  locale: Locale;
  current?: LegalKey;
  className?: string;
}) {
  const t = dict(locale);
  return (
    <nav aria-label={t.legalNavAria} className={className}>
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-[calc(13px*var(--text-scale,1))]">
        {LINKS.map((l) => (
          <li key={l.key}>
            <Link
              href={l.href}
              aria-current={current === l.key ? "page" : undefined}
              className={clsx(
                "underline-offset-4 hover:underline",
                current === l.key ? "text-ink" : "text-faint hover:text-muted",
              )}
            >
              {t[l.label]}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
