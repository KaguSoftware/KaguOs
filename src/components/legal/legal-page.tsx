import Link from "next/link";
import { cookies } from "next/headers";
import { LanguageSwitch, LanguageToggle } from "@/components/portal/language-toggle";
import { dict } from "@/lib/i18n";
import { LEGAL, legalDoc, type LegalKey } from "@/lib/legal";
import { LOCALE_COOKIE, parseLocale } from "@/lib/locale";
import { TEXT_SIZE_COOKIE, parseTextSize, textScaleCss } from "@/lib/text-size";
import { LegalLinks } from "./legal-links";
import { LegalPhoneBar } from "./legal-phone-bar";

/**
 * One public document page. Reads the same `kagu-locale` cookie as /login and
 * offers the same toggle, so a client who reads Arabic gets the Arabic policy
 * and a store reviewer gets English by default.
 *
 * "Back to KaguOs" goes to `/`: a signed-in visitor lands on their home, a
 * signed-out one is bounced to /login by the proxy — both are right. On a
 * phone it is the back chevron of a small top bar (with the language switch
 * at its other end) instead of a text link: these pages sit outside both app
 * shells, so there is no shell nav bar to put it in. That chevron goes BACK
 * when the page was reached from inside the app (the team's More tab, the
 * portal's Account), and to `/` only when there is nothing of ours to go
 * back to; see LegalPhoneBar.
 *
 * Text size: outside both shells, so neither layout sets `--text-scale`.
 * Read the same cookie here, or someone who enlarged the text in Account
 * would open the privacy policy at the default size, with pinch-zoom off.
 *
 * The title and its rule are static. They used to rise and wipe in on every
 * load, which replayed each time a reader moved between the four documents.
 *
 * One 16px phone gutter (more in landscape, where the side insets need it),
 * and the body keeps the column's measure.
 */
export async function LegalPage({ doc: key }: { doc: LegalKey }) {
  const locale = parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  const t = dict(locale);
  const doc = legalDoc(key, locale);
  const textSize = parseTextSize((await cookies()).get(TEXT_SIZE_COOKIE)?.value);

  return (
    <main className="mx-auto w-full max-w-2xl pb-16 max-md:pl-[max(1rem,env(safe-area-inset-left))] max-md:pr-[max(1rem,env(safe-area-inset-right))] max-md:pt-[calc(45px+env(safe-area-inset-top)+1.5rem)] md:px-6 md:pt-14">
      <style>{textScaleCss(textSize)}</style>
      <LegalPhoneBar
        backHref="/"
        backLabel={t.legalBack}
        title={doc.title}
        trailing={<LanguageSwitch current={locale} label={t.language} />}
      />

      <div className="mb-10 hidden items-center justify-between gap-4 md:flex">
        <Link
          href="/"
          className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          {t.legalBack}
        </Link>
        <LanguageToggle current={locale} label={t.language} />
      </div>

      <h1 className="text-balance text-[clamp(34px,9vw,48px)] font-semibold leading-[1.02] tracking-[-0.04em] text-ink">
        {doc.title}
      </h1>
      <span aria-hidden className="mt-3 block h-[3px] w-12 rounded-full bg-primary" />
      <p className="mt-3 font-mono text-xs text-faint">{t.legalUpdated(LEGAL.updated)}</p>
      {t.legalTranslationNote && (
        <p className="mt-2 text-xs text-faint">{t.legalTranslationNote}</p>
      )}

      <p className="mt-8 text-pretty text-[calc(15px*var(--text-scale,1))] leading-relaxed text-ink">{doc.intro}</p>

      <div className="mt-10 space-y-9">
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2 className="mb-3 text-balance text-lg font-semibold tracking-tight text-ink">{s.heading}</h2>
            {s.paragraphs?.map((p) => (
              <p key={p} className="mb-3 text-pretty text-[calc(15px*var(--text-scale,1))] leading-relaxed text-muted">
                {p}
              </p>
            ))}
            {s.list && (
              <ul className="list-disc space-y-2 ps-5 text-[calc(15px*var(--text-scale,1))] leading-relaxed text-muted marker:text-faint">
                {s.list.map((li) => (
                  <li key={li} className="text-pretty">{li}</li>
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
