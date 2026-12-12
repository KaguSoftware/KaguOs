import { arPlural } from "@/lib/i18n";
import type { Locale } from "@/lib/locale";

/**
 * The handful of words the portal's phone chrome (tab bar, date sheet) needs
 * that `lib/i18n.ts` doesn't have yet.
 *
 * Same contract as the dictionary: `PhoneCopy` is derived from the English, so
 * a missing Arabic key is a type error. It lives here only because
 * `lib/i18n.ts` was frozen while the phone shell was built; fold these keys
 * into `en` / `ar` there (and drop this file) the next time the dictionary is
 * open. Plain functions are fine: the server layout resolves them and only
 * strings cross into client components.
 */
const en = {
  /** The bottom sheet's screen-reader Close button (the date picker's sheet). */
  close: "Close",
  /** Spoken after the Inputs tab's count badge. */
  packsToFinish: (n: number) => (n === 1 ? "One pack to finish" : `${n} packs to finish`),
};

type PhoneCopy = typeof en;

const ar: PhoneCopy = {
  close: "إغلاق",
  packsToFinish: (n: number) =>
    arPlural(
      n,
      "حزمة واحدة بانتظاركم",
      "حزمتان بانتظاركم",
      `${n} حزم بانتظاركم`,
      `${n} حزمة بانتظاركم`
    ),
};

export function phoneCopy(locale: Locale): PhoneCopy {
  return locale === "ar" ? ar : en;
}
