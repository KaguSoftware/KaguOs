import { type IntakeChoice, type IntakeField, type IntakeCard } from "@/lib/intake/schema";
import { INTAKE_PACKS } from "@/lib/intake/packs";

/* ── Reading a pack ───────────────────────────────────────────────────────── */

/**
 * The storage key for one answer, namespaced by pack.
 *
 * The pack is in the key so that switching a project's pack doesn't merge two
 * different questionnaires into one set of answers — `decisions.tax.mode` means
 * different things in the two packs, and the general one has no Kurdish
 * question at all. Switching now hides the old answers rather than corrupting
 * them, and switching back brings them intact.
 */
export function answerKey(packKey: string, cardKey: string, fieldKey: string) {
  return `${packKey}.${cardKey}.${fieldKey}`;
}

/** Same reasoning for repeating rows. */
export function tableKey(packKey: string, cardKey: string) {
  return `${packKey}.${cardKey}`;
}

export type AnswerMap = Record<string, string>;

/** One repeating row as the form and the review both read it. */
export type IntakeRow = {
  id: string;
  table_key: string;
  data: Record<string, string>;
  sort: number;
};

export const isBlank = (value: string | undefined) => !value || value.trim() === "";

/** Multi-select values travel as one comma-joined string. */
export function splitMulti(value: string | undefined): string[] {
  return (value ?? "").split(",").map((v) => v.trim()).filter(Boolean);
}

export function joinMulti(values: string[]): string {
  return [...new Set(values.filter(Boolean))].join(",");
}

/**
 * The fields of a card that are actually on screen right now — a `showWhen`
 * field whose condition isn't met is not merely hidden, it is absent from the
 * completion arithmetic. Otherwise answering "0% tax" would leave a permanently
 * unanswerable "rate per group" dragging the meter down, and a club that closes
 * on Fridays could never reach 100%.
 */
export function visibleFields(
  packKey: string,
  card: IntakeCard,
  answers: AnswerMap
): IntakeField[] {
  if (card.kind !== "fields") return [];
  return card.fields.filter((field) => {
    if (!field.showWhen) return true;
    const current = answers[answerKey(packKey, card.key, field.showWhen.key)] ?? "";
    return field.showWhen.values.includes(current);
  });
}

/** Is one repeating row filled in enough to count? */
export function rowComplete(card: IntakeCard, row: IntakeRow): boolean {
  if (card.kind !== "table") return false;
  return card.columns.every((column) =>
    column.required ? !isBlank(row.data?.[column.key]) : true
  );
}

/** Has the person typed anything at all into this row? */
export function rowTouched(row: IntakeRow): boolean {
  return Object.values(row.data ?? {}).some((value) => !isBlank(value));
}

/** Human text for a stored choice value — the review screen shows words, not tokens. */
export function choiceLabel(
  options: IntakeChoice[] | undefined,
  value: string
): { label: string; labelAr?: string } {
  const hit = options?.find((option) => option.value === value);
  return hit ? { label: hit.label, labelAr: hit.labelAr } : { label: value };
}

/* ── Validation, for the write path ───────────────────────────────────────── */

/**
 * Every legal answer key across every pack, built once.
 *
 * Server actions are reachable by direct POST — not only through the form — so
 * "the catalogue says this key exists" is a real check. It spans all packs
 * rather than the project's own, deliberately: knowing which pack a project
 * uses would cost a round-trip on every keystroke's save, and the worst a
 * cross-pack key can do is sit in a row nothing ever reads (keys are namespaced
 * by pack, so it cannot collide with a live answer).
 */
const ANSWER_KEYS: ReadonlySet<string> = new Set(
  Object.values(INTAKE_PACKS).flatMap((pack) =>
    pack.sections.flatMap((section) =>
      section.cards.flatMap((card) =>
        card.kind === "fields"
          ? card.fields.map((field) => answerKey(pack.key, card.key, field.key))
          : []
      )
    )
  )
);

export function isKnownAnswerKey(key: string): boolean {
  return ANSWER_KEYS.has(key);
}

/** The table card behind a namespaced table key, across all packs. */
export function findTable(key: string): (IntakeCard & { kind: "table" }) | undefined {
  for (const pack of Object.values(INTAKE_PACKS)) {
    for (const section of pack.sections) {
      for (const card of section.cards) {
        if (card.kind === "table" && tableKey(pack.key, card.key) === key) return card;
      }
    }
  }
  return undefined;
}

/**
 * Strip a submitted row down to the columns the catalogue actually defines,
 * trimmed and length-capped. Unknown keys are dropped rather than rejected: a
 * browser running yesterday's bundle after a column was renamed should save the
 * columns it still knows about, not fail the whole row.
 */
export function sanitizeRow(
  card: IntakeCard & { kind: "table" },
  data: Record<string, unknown>
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const column of card.columns) {
    const raw = data?.[column.key];
    if (raw == null) continue;
    const value = String(raw).trim().slice(0, 2000);
    if (value) clean[column.key] = value;
  }
  return clean;
}
