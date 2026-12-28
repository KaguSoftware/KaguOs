import { type IntakeChoice, type IntakeField } from "@/lib/intake/schema";

/* ── Shared vocabulary, so two packs can't drift on the same idea ─────────── */

export const UNIT_OPTIONS: IntakeChoice[] = [
  { value: "g", label: "g", labelAr: "غرام" },
  { value: "ml", label: "ml", labelAr: "مل" },
  { value: "pc", label: "pc", labelAr: "قطعة" },
];

export const DAYS: { key: string; en: string; ar: string }[] = [
  { key: "sat", en: "Saturday", ar: "السبت" },
  { key: "sun", en: "Sunday", ar: "الأحد" },
  { key: "mon", en: "Monday", ar: "الاثنين" },
  { key: "tue", en: "Tuesday", ar: "الثلاثاء" },
  { key: "wed", en: "Wednesday", ar: "الأربعاء" },
  { key: "thu", en: "Thursday", ar: "الخميس" },
  { key: "fri", en: "Friday", ar: "الجمعة" },
];

export const ALLERGENS: IntakeChoice[] = [
  { value: "gluten", label: "gluten", labelAr: "غلوتين" },
  { value: "dairy", label: "dairy", labelAr: "ألبان" },
  { value: "eggs", label: "eggs", labelAr: "بيض" },
  { value: "nuts", label: "nuts", labelAr: "مكسرات" },
  { value: "peanuts", label: "peanuts", labelAr: "فول سوداني" },
  { value: "sesame", label: "sesame", labelAr: "سمسم" },
  { value: "soy", label: "soy", labelAr: "صويا" },
  { value: "fish", label: "fish", labelAr: "سمك" },
  { value: "shellfish", label: "shellfish", labelAr: "محار" },
];

/**
 * The seven-day opening-hours grid, as fields rather than a table.
 *
 * The form it comes from is a fixed grid: seven named days, each with a Closed
 * tick and two times that grey out when it's ticked. A free-form table would
 * let someone answer for six days and never notice — which is the exact failure
 * the fixed grid exists to prevent. `showWhen` reproduces the greying-out, and
 * because a hidden field is never counted, a closed day costs nothing on the
 * meter.
 */
export function hoursFields(): IntakeField[] {
  return DAYS.flatMap((day) => [
    {
      key: day.key,
      label: day.en,
      labelAr: day.ar,
      kind: "choice" as const,
      required: true,
      span: 4,
      options: [
        { value: "open", label: "Open", labelAr: "مفتوح" },
        { value: "closed", label: "Closed", labelAr: "مغلق" },
      ],
    },
    {
      key: `${day.key}Open`,
      label: "Opens",
      labelAr: "يفتح",
      kind: "text" as const,
      required: true,
      span: 4,
      placeholder: "09:00",
      showWhen: { key: day.key, values: ["open"] },
    },
    {
      key: `${day.key}Close`,
      label: "Closes",
      labelAr: "يغلق",
      kind: "text" as const,
      required: true,
      span: 4,
      placeholder: "24:00",
      showWhen: { key: day.key, values: ["open"] },
    },
  ]);
}
