import Link from "next/link";
import { cookies } from "next/headers";
import { LanguageToggle } from "@/components/portal/language-toggle";
import { AccentRule, RiseText } from "@/components/ui/rise-text";
import { dict } from "@/lib/i18n";
import { LEGAL, legalDoc, type LegalKey } from "@/lib/legal";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";
import { LegalLinks } from "./legal-links";

/**
 * One public document page. Reads the same `kagu-locale` cookie as /login and
 * offers the same toggle, so a client who reads Arabic gets the Arabic policy
 * and a store reviewer gets English by default.
 *
 * "Back to KaguOs" goes to `/`: a signed-in visitor lands on their home, a
 * signed-out one is bounced to /login by the proxy — both are right.
 */
export async function LegalPage({ doc: key }: { doc: LegalKey }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const t = dict(locale);
  const doc = legalDoc(key, locale);

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-[max(2rem,env(safe-area-inset-top))] md:px-6 md:pt-14">
      <div className="mb-10 flex items-center justify-between gap-4">
        <Link
          href="/"
          className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          {t.legalBack}
        </Link>
        <LanguageToggle current={locale} label={t.language} />
      </div>

      <h1 className="text-[clamp(34px,9vw,48px)] font-semibold leading-[1.02] tracking-[-0.04em] text-ink">
        <RiseText delay={40} duration={600}>
          {doc.title}
        </RiseText>
      </h1>
      <AccentRule color="var(--primary)" delay={200} />
      <p className="mt-3 font-mono text-xs text-faint">{t.legalUpdated(LEGAL.updated)}</p>
      {t.legalTranslationNote && (
        <p className="mt-2 text-xs text-faint">{t.legalTranslationNote}</p>
      )}

      <p className="mt-8 text-[15px] leading-relaxed text-ink">{doc.intro}</p>

      <div className="mt-10 space-y-9">
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="mb-3 text-lg font-semibold tracking-tight text-ink">{s.heading}</h2>
            {s.paragraphs?.map((p) => (
              <p key={p} className="mb-3 text-[15px] leading-relaxed text-muted">
                {p}
              </p>
            ))}
            {s.list && (
              <ul className="list-disc space-y-2 ps-5 text-[15px] leading-relaxed text-muted marker:text-faint">
                {s.list.map((li) => (
                  <li key={li}>{li}</li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>

      <footer className="mt-14 border-t border-line pt-6 pb-[env(safe-area-inset-bottom)]">
        <LegalLinks locale={locale} current={key} />
      </footer>
    </main>
  );
}
