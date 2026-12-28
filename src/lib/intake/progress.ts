import { type IntakeDue, type IntakePackDef } from "@/lib/intake/schema";
import { answerKey, tableKey, type AnswerMap, type IntakeRow, isBlank, visibleFields, rowComplete, rowTouched } from "@/lib/intake/answers";

/**
 * One line of the completion checklist. `ok` is binary and unforgiving; `note`
 * is where nuance goes — "3 rows still incomplete", "waiting on the accountant"
 * — so the meter stays honest and the client still knows what to do next.
 */
export type IntakeCheck = {
  cardKey: string;
  sectionKey: string;
  label: string;
  labelAr?: string;
  due: IntakeDue;
  ok: boolean;
  note?: string;
  /**
   * Only ever set for a flag note, and only when the pack carries an Arabic one
   * — the counted notes ("3 still to answer") arrive already in the caller's
   * language via `CheckNotes`, so there is nothing to pick between. Same shape
   * as `label`/`labelAr`: the renderer picks, this function does not.
   */
  noteAr?: string;
  /** Optional cards never move the meter, and are listed as "if it applies". */
  optional: boolean;
};

/**
 * The three notes `buildChecks` has to MANUFACTURE rather than read out of a
 * pack: they count rows and unanswered questions, so no static string can hold
 * them.
 *
 * They are a parameter because `buildChecks` is one function serving two
 * audiences — the client's form, which may be in Arabic, and the team's review
 * screen, which is always English. It is a pure function over pack data and
 * cannot import the dictionary without dragging the app's locale into the
 * catalogue, so the caller resolves the three sentences and passes them in.
 * Leave the argument off and you get today's English, which is exactly what
 * every team-side call site wants.
 */
export type CheckNotes = {
  lineCount: (n: number) => string;
  linesIncomplete: (n: number) => string;
  stillToAnswer: (n: number) => string;
};

const EN_CHECK_NOTES: CheckNotes = {
  lineCount: (n) => `${n} ${n === 1 ? "line" : "lines"}`,
  linesIncomplete: (n) => `${n} ${n === 1 ? "line is" : "lines are"} missing something`,
  stillToAnswer: (n) => `${n} still to answer`,
};

/**
 * Walk a whole pack once and say, per card, whether it's answered.
 *
 * Deliberately one pass producing one array, rather than a predicate per card:
 * the client's meter, the client's checklist and the team's review screen all
 * consume this, and three call sites re-deriving "is the pack done" is how they
 * end up disagreeing by one.
 */
export function buildChecks(
  pack: IntakePackDef,
  answers: AnswerMap,
  rows: IntakeRow[],
  notes: CheckNotes = EN_CHECK_NOTES
): IntakeCheck[] {
  const checks: IntakeCheck[] = [];

  for (const section of pack.sections) {
    for (const card of section.cards) {
      // Prose panels have nothing to answer, so they are not outstanding items.
      if (card.kind === "note") continue;

      const base = {
        cardKey: card.key,
        sectionKey: section.key,
        label: card.title,
        labelAr: card.titleAr,
        due: card.due,
      };

      if (card.kind === "table") {
        const key = tableKey(pack.key, card.key);
        const mine = rows.filter((row) => row.table_key === key);
        const complete = mine.filter((row) => rowComplete(card, row));
        const partial = mine.filter((row) => rowTouched(row) && !rowComplete(card, row));
        const minRows = card.minRows ?? 0;
        const rowNotes: string[] = [];
        if (complete.length > 0) {
          rowNotes.push(notes.lineCount(complete.length));
        }
        if (partial.length > 0) {
          rowNotes.push(notes.linesIncomplete(partial.length));
        }
        checks.push({
          ...base,
          optional: minRows === 0,
          ok:
            complete.length >= Math.max(minRows, 1) ||
            (minRows === 0 && mine.length === 0),
          note: rowNotes.join(" · ") || undefined,
        });
        continue;
      }

      const fields = visibleFields(pack.key, card, answers);
      const required = fields.filter((field) => field.required);
      const missing = required.filter((field) =>
        isBlank(answers[answerKey(pack.key, card.key, field.key)])
      );

      // A card with no required fields is a nice-to-have; it shows in the list
      // so nobody wonders where it went, but it can't hold the pack back.
      const optional = required.length === 0;
      const flagged =
        card.flag &&
        card.flag.values.includes(
          answers[answerKey(pack.key, card.key, card.flag.key)] ?? ""
        );

      checks.push({
        ...base,
        optional,
        ok: optional
          ? fields.some((field) => !isBlank(answers[answerKey(pack.key, card.key, field.key)]))
          : missing.length === 0,
        note: flagged
          ? card.flag!.note
          : missing.length > 0
            ? notes.stillToAnswer(missing.length)
            : undefined,
        noteAr: flagged ? card.flag!.noteAr : undefined,
      });
    }
  }

  return checks;
}

export type IntakeProgress = {
  done: number;
  total: number;
  pct: number;
  /** Week-1 checks only — the ones that decide whether the build can start. */
  week1Done: number;
  week1Total: number;
};

/**
 * The meter. Optional cards are excluded from BOTH sides of the fraction: a
 * business with no sub-recipes should be able to reach 100%, and a pack that
 * tops out at 84% for everyone teaches people to ignore the number.
 */
export function progressOf(checks: IntakeCheck[]): IntakeProgress {
  const counted = checks.filter((check) => !check.optional);
  const done = counted.filter((check) => check.ok).length;
  const total = counted.length;
  const week1 = counted.filter((check) => check.due === "week1");
  return {
    done,
    total,
    pct: total === 0 ? 0 : Math.round((done / total) * 100),
    week1Done: week1.filter((check) => check.ok).length,
    week1Total: week1.length,
  };
}
