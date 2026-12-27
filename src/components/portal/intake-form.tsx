"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  Send,
  Trash2,
  TriangleAlert,
  Undo2,
} from "lucide-react";
import {
  addIntakeRow,
  deleteIntakeRow,
  reopenIntake,
  saveIntakeAnswer,
  saveIntakeRow,
  submitIntake,
} from "@/lib/actions/intake";
import type { ActionResult } from "@/lib/actions/account";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { DatePicker, type DatePickerLabels } from "@/components/ui/date-picker";
import { Panel } from "@/components/ui/panel";
import { ConfirmSheet } from "@/components/ui/sheet";
import { ProgressMeter } from "@/components/portal/progress-meter";
import { useAction } from "@/lib/use-action";
import {
  answerKey,
  buildChecks,
  DUE_ORDER,
  joinMulti,
  progressOf,
  splitMulti,
  tableKey,
  visibleFields,
  type AnswerMap,
  type CheckNotes,
  type IntakeCard,
  type IntakeChoice,
  type IntakeColumn,
  type IntakeDue,
  type IntakeField,
  type IntakePackDef,
  type IntakeRow,
} from "@/lib/intake";
import { dict } from "@/lib/i18n";
import { isArabicText, pick, type Locale } from "@/lib/locale";
import { isTouchDevice } from "@/lib/use-touch";
import { cn, formatRelativeIn, isolate } from "@/lib/utils";

/**
 * The client's input pack.
 *
 * ── Why this is one big client component ────────────────────────────────────
 *
 * Two things force it. Conditional questions ("what's the rate per group?"
 * appears the instant you say some items carry tax; a day's opening times
 * disappear the instant you mark it closed) have to be immediate, and the
 * completion meter has to move as you answer — a form that reported progress
 * one server round-trip late would feel broken on the hotel wifi this will
 * actually be filled in on. So the answers live here, and the server is written
 * to rather than read from while the pack is open.
 *
 * Local state is seeded from the props ONCE and never re-adopts them. Every
 * save revalidates the route, so adopting fresh props would let a save in one
 * field overwrite what was being typed in another. React preserves this
 * component's state across those re-renders, so seeding once is both simpler
 * and more correct. ⚠️ That is also why the language toggle calls
 * `router.refresh()` rather than navigating: a navigation would remount this
 * and lose whatever is half-typed.
 *
 * ── Why it saves on blur rather than behind a Save button ───────────────────
 *
 * The form it replaces was an HTML file that autosaved into the browser's own
 * storage and produced a zip to email back. Every failure mode of that is a
 * lost afternoon: a cleared cache, a second device, a tab that closed. Here an
 * answer is in the database the moment it leaves the field, where the team can
 * already see it — so a half-finished pack is useful to Kagu instead of being
 * invisible until it's done.
 *
 * ── One section at a time ───────────────────────────────────────────────────
 *
 * This used to render all nine sections and every card expanded, on one page,
 * under a jump list you saw once and then scrolled past. The result was a wall:
 * no sense of where you were, no sense of how much was left, and a scroll
 * position as the only state. It is now a step per section plus a review step —
 * the rail says where you are and what is left in each, the sticky header keeps
 * the meter and the save state in view, and each screen is short enough to
 * finish in one sitting.
 *
 * ── One language at a time ──────────────────────────────────────────────────
 *
 * Also new. Every label used to render its English and its Arabic stacked, on
 * the reasoning that the filler and the reader don't share a language. They
 * don't — but they are two different PEOPLE, so the fix is a per-viewer toggle
 * (lib/locale.ts), not two languages in one column. `pick()` chooses a half and
 * falls back to English when a pack has no Arabic.
 *
 * `rtl` on a FIELD is a different thing entirely and survives the toggle: it
 * marks a field whose CONTENT is Arabic — the Arabic half of a bilingual menu
 * item — so that input runs right-to-left even for a client reading the
 * interface in English.
 */

const SPAN: Record<number, string> = {
  1: "sm:col-span-1",
  2: "sm:col-span-2",
  3: "sm:col-span-3",
  4: "sm:col-span-4",
  5: "sm:col-span-5",
  6: "sm:col-span-6",
  7: "sm:col-span-7",
  8: "sm:col-span-8",
  9: "sm:col-span-9",
  10: "sm:col-span-10",
  11: "sm:col-span-11",
  12: "sm:col-span-12",
};

function span(n: number | undefined, fallback = 12) {
  return SPAN[n ?? fallback] ?? SPAN[fallback];
}

const WEEK_NUM: Record<IntakeDue, number> = { week1: 1, week2: 2, week3: 3 };

/**
 * Return on a phone's keyboard. A one-line answer has no form to submit, so
 * the key (labelled "Done" by `enterKeyHint`) closes the keyboard, and the
 * blur saves the answer as it always does. Desktop keeps Enter inert, as it
 * was.
 */
function doneOnReturn(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key === "Enter" && !event.nativeEvent.isComposing && isTouchDevice()) {
    event.currentTarget.blur();
  }
}

/**
 * The label above every control.
 *
 * ⚠️ This was `font-mono text-[10px] uppercase tracking-wider text-faint`. On a
 * form, the question is the content — and that made it the smallest,
 * lowest-contrast, hardest-to-scan text on the page, in a colour DESIGN.md
 * itself reserves for "meta text, never body copy". It is now ordinary body
 * text in `ink`: the thing you are answering should be the thing you can read.
 *
 * Renders a real `<label htmlFor>` for a real control and a plain `<span id>`
 * for the chip groups, which have no single element to point at. A `<label>`
 * wrapping nothing is worse than no label: a screen reader announces it as a
 * form control that cannot be operated.
 */
function ControlLabel({
  text,
  htmlFor,
  id,
  required,
  requiredLabel,
  lang,
}: {
  text: string;
  htmlFor?: string;
  id?: string;
  required?: boolean;
  requiredLabel: string;
  /** `"ar"` only when `text` really came back Arabic — see `isArabicText`. */
  lang?: string;
}) {
  const classes =
    "mb-1.5 block text-[calc(15px*var(--text-scale,1))] font-medium leading-snug text-ink";
  const inner = (
    <>
      {/* `lang` sits on the question text, not on the whole label, so the
          required marker's aria-label — always in the interface language — is
          not dragged into the pack string's language with it. */}
      <span lang={lang}>{text}</span>
      {required && (
        <span className="ms-1 text-primary-dim" aria-label={requiredLabel}>
          *
        </span>
      )}
    </>
  );
  return htmlFor ? (
    <label htmlFor={htmlFor} className={classes}>
      {inner}
    </label>
  ) : (
    <span id={id} className={classes}>
      {inner}
    </span>
  );
}

/** One chip. Shared by the one-of-N and many-of-N groups so they can't drift. */
function Chip({
  label,
  active,
  onClick,
  disabled,
  lang,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  disabled?: boolean;
  /** `"ar"` only when `label` really came back Arabic — see `isArabicText`. */
  lang?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      lang={lang}
      className={cn(
        // Bigger than it was (px-3 py-1.5 at 13px): these are the primary
        // controls on several sections and they are tapped on a tablet. 44px
        // on touch.
        "chrome pressable min-h-10 rounded-full border px-4 py-2 text-[calc(14px*var(--text-scale,1))] touch:min-h-11",
        "transition-[color,background-color,border-color,transform] duration-150 ease-mac active:scale-[0.98]",
        "disabled:pointer-events-none disabled:opacity-50",
        active
          ? "border-primary bg-primary font-medium text-primary-ink"
          : "border-line-strong bg-raised text-muted hover:border-faint hover:text-ink"
      )}
    >
      {label}
    </button>
  );
}

/**
 * A one-of-N answer as chips.
 *
 * Not a dropdown: these questions have two to five answers, all of which are
 * worth reading before deciding, and a dropdown hides four of them behind a
 * click. Re-clicking the chosen chip does NOT clear it — every one of these
 * questions has a real answer, so "no answer" is never a state worth one
 * accidental tap.
 */
function ChoiceChips({
  options,
  value,
  onPick,
  labelledBy,
  locale,
}: {
  options: IntakeChoice[];
  value: string;
  onPick: (value: string) => void;
  labelledBy: string;
  locale: Locale;
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Chip
          key={option.value}
          label={pick(locale, option.label, option.labelAr)}
          lang={isArabicText(locale, option.labelAr) ? "ar" : undefined}
          active={value === option.value}
          onClick={() => onPick(option.value)}
        />
      ))}
    </div>
  );
}

/**
 * A many-of-N answer as chips — allergens, the days a price rule covers.
 *
 * Toggling IS the interaction here, so unlike the single-pick group a second
 * click removes. Stored as one comma-joined string, which is what the original
 * form's export produced and what a human reading the row expects to see.
 */
function MultiChips({
  options,
  value,
  onChange,
  labelledBy,
  locale,
}: {
  options: IntakeChoice[];
  value: string;
  onChange: (value: string) => void;
  labelledBy: string;
  locale: Locale;
}) {
  const picked = splitMulti(value);
  return (
    <div role="group" aria-labelledby={labelledBy} className="flex flex-wrap gap-2">
      {options.map((option) => {
        const active = picked.includes(option.value);
        return (
          <Chip
            key={option.value}
            label={pick(locale, option.label, option.labelAr)}
            lang={isArabicText(locale, option.labelAr) ? "ar" : undefined}
            active={active}
            onClick={() =>
              onChange(
                joinMulti(
                  active
                    ? picked.filter((v) => v !== option.value)
                    : [...picked, option.value]
                )
              )
            }
          />
        );
      })}
    </div>
  );
}

/**
 * Two-step delete for one line of a table — quiet enough to sit on every row.
 *
 * Desktop arms on the first click and removes on the second. On touch the
 * first tap opens a confirm sheet that names the line instead: an armed
 * button is easy to miss under a thumb, and the second tap lands wherever the
 * button has moved to.
 */
function RemoveLine({
  onConfirm,
  label,
  remove,
  armedLabel,
  sheet,
}: {
  onConfirm: () => void;
  /** "line 2 of Menu items": the button's accessible name after `remove`. */
  label: string;
  remove: string;
  /** Desktop's armed text, e.g. "Remove line?". */
  armedLabel: string;
  /** The touch confirm sheet: the question naming the line, what goes with
      it, and its localized Cancel and screen-reader Close. */
  sheet: { title: string; message: string; cancel: string; close: string };
}) {
  const [armed, setArmed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);

  // Confirming in the sheet removes this line, and the sheet goes with it, so
  // focus would fall to <body>. Hand it to the line above's Remove, or to the
  // table's "Add line" for the first line. Done before the removal, while
  // both are in the DOM; the sheet keeps focus that moved on purpose.
  function focusNeighbour() {
    const line = ref.current?.closest("li");
    const target =
      line?.previousElementSibling?.querySelector<HTMLElement>("[data-remove-line]") ??
      line?.closest("[data-intake-table]")?.querySelector<HTMLElement>("[data-add-line]");
    target?.focus({ preventScroll: true });
  }

  return (
    <>
      <button
        ref={ref}
        type="button"
        data-remove-line
        aria-label={armed ? sheet.title : `${remove} ${label}`}
        onBlur={() => setArmed(false)}
        onClick={() => {
          if (isTouchDevice()) {
            setConfirming(true);
            return;
          }
          if (!armed) {
            setArmed(true);
            return;
          }
          setArmed(false);
          onConfirm();
        }}
        className={cn(
          "chrome pressable inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[calc(13px*var(--text-scale,1))] touch:min-h-11 touch:px-3",
          "transition-colors duration-150",
          armed ? "text-danger" : "text-faint hover:text-danger"
        )}
      >
        <Trash2 className="size-3.5" aria-hidden />
        {armed ? armedLabel : remove}
      </button>
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={sheet.title}
        message={sheet.message}
        confirmLabel={remove}
        cancelLabel={sheet.cancel}
        closeLabel={sheet.close}
        destructive
        onConfirm={() => {
          focusNeighbour();
          onConfirm();
        }}
      />
    </>
  );
}

export function IntakeForm({
  projectId,
  projectName,
  pack,
  initialAnswers,
  initialRows,
  initialSubmittedAt,
  locale,
  intro,
  dateLabels,
  toastGeneric,
}: {
  projectId: string;
  projectName: string;
  /** WHICH questions this project asks — see projects.intake_pack (0073). */
  pack: IntakePackDef;
  initialAnswers: AnswerMap;
  initialRows: IntakeRow[];
  initialSubmittedAt: string | null;
  locale: Locale;
  intro: string;
  /**
   * Two bundles of already-resolved STRINGS, built by the page that reads the
   * locale cookie, because the places that need them sit BELOW this file —
   * inside the date picker and inside `useAction`'s catch. Same shape as
   * `intro`.
   *
   * ⚠️ Strings only. Everything in this prop list crosses the server→client
   * boundary and is serialised, so a prop holding a FUNCTION throws
   * "Functions cannot be passed directly to Client Components" and takes the
   * whole page down — which is exactly what a `checkNotes` prop carrying
   * `t.lineCount` and its two siblings did. `buildChecks`'s three counted
   * sentences are built HERE now, from the dictionary this component already
   * imports; see `checks` below.
   */
  dateLabels: DatePickerLabels;
  /** For `useAction`'s catch-all, which is the one error path here that has no server message to show. */
  toastGeneric: string;
}) {
  const t = dict(locale);
  const { run, pending, toast } = useAction();
  const [answers, setAnswers] = useState<AnswerMap>(initialAnswers);
  const [rows, setRows] = useState<IntakeRow[]>(initialRows);
  const [sentAt, setSentAt] = useState<string | null>(initialSubmittedAt);
  // Three states, because "did that save?" is the one question a form without a
  // Save button has to answer without being asked.
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  /**
   * Answer keys and row ids whose last save failed. Their text is on screen and
   * counted by the meter but NOT in the database, so it is said in the header
   * and sent again on the next blur, on "Try again" and before Send.
   */
  const [unsaved, setUnsaved] = useState<ReadonlySet<string>>(new Set());
  /** `pack.sections.length` is the review step — one past the last section. */
  const [step, setStep] = useState(0);
  const topRef = useRef<HTMLDivElement>(null);

  // The three counted sentences ("3 lines", "2 still to answer") are built
  // here rather than handed down: they are FUNCTIONS of a row count, and a
  // function cannot cross the server→client boundary. `dict()` is already
  // imported above and `t` is a stable module-level object per locale, so this
  // memo re-runs only when the answers actually change.
  const checkNotes = useMemo<CheckNotes>(
    () => ({
      lineCount: t.lineCount,
      linesIncomplete: t.linesIncomplete,
      stillToAnswer: t.stillToAnswer,
    }),
    [t]
  );

  const checks = useMemo(
    () => buildChecks(pack, answers, rows, checkNotes),
    [pack, answers, rows, checkNotes]
  );
  const progress = useMemo(() => progressOf(checks), [checks]);

  /** Per-section counts, for the rail. Optional cards never count, as upstream. */
  const perSection = useMemo(() => {
    const map = new Map<string, { done: number; total: number }>();
    for (const section of pack.sections) {
      const counted = checks.filter(
        (c) => c.sectionKey === section.key && !c.optional
      );
      map.set(section.key, {
        done: counted.filter((c) => c.ok).length,
        total: counted.length,
      });
    }
    return map;
  }, [pack.sections, checks]);

  const reviewStep = pack.sections.length;
  const section = step < reviewStep ? pack.sections[step] : null;

  /**
   * Moving between steps puts you at the top of the new one. Without this the
   * browser keeps the old scroll offset and a short section opens halfway down
   * its own content, which reads as a rendering bug.
   */
  const goTo = useCallback((next: number) => {
    setStep(next);
    topRef.current?.scrollIntoView({ block: "start", behavior: "auto" });
  }, []);

  function markUnsaved(id: string, failed: boolean) {
    setUnsaved((prev) => {
      if (prev.has(id) === failed) return prev;
      const next = new Set(prev);
      if (failed) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** Does this card hold anything that is only on this screen? */
  function cardUnsaved(cardKey: string) {
    // An answer key is its card's key plus one dot-free segment.
    return [...unsaved].some(
      (id) =>
        (rows.find((r) => r.id === id)?.table_key ??
          id.slice(0, id.lastIndexOf("."))) === tableKey(pack.key, cardKey)
    );
  }

  /** One save, remembered under its answer key or row id until it lands. */
  async function tracked(id: string, save: () => Promise<ActionResult>) {
    let saved = false;
    try {
      const result = await save();
      saved = Boolean(result?.ok);
      return result;
    } finally {
      markUnsaved(id, !saved);
    }
  }

  /**
   * Send every failed save again; the first failure, or ok.
   *
   * All dispatched at once rather than in an await loop: server actions run in
   * the order they were called, so anything typed after this lands after it
   * instead of being overwritten by the older value.
   */
  async function resendUnsaved(): Promise<ActionResult> {
    const done: ActionResult = { ok: true, message: "" };
    const results = await Promise.all(
      [...unsaved].map((id) => {
        const row = rows.find((r) => r.id === id);
        if (row)
          return tracked(id, () =>
            saveIntakeRow(projectId, id, row.table_key, row.data)
          );
        // Neither a row nor an answer: a line whose removal is in flight.
        if (!(id in answers)) return done;
        return tracked(id, () => saveIntakeAnswer(projectId, id, answers[id]));
      })
    );
    return results.find((result) => !result?.ok) ?? done;
  }

  function persist(fn: () => Promise<ActionResult>) {
    setSaveState("saving");
    run(fn, {
      onSuccess: () => setSaveState("saved"),
      // The rollback slot doubles as the failure signal: useAction has already
      // toasted the reason, and leaving the indicator on "Saving…" forever
      // would be the one lie this control can tell.
      rollback: () => setSaveState("idle"),
      fallbackError: toastGeneric,
    });
  }

  function setAnswer(cardKey: string, fieldKey: string, value: string) {
    const key = answerKey(pack.key, cardKey, fieldKey);
    setAnswers((prev) => ({ ...prev, [key]: value }));
    persist(() => tracked(key, () => saveIntakeAnswer(projectId, key, value)));
  }

  function setCell(row: IntakeRow, column: IntakeColumn, value: string) {
    const next = { ...row.data, [column.key]: value };
    setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, data: next } : r)));
    persist(() =>
      tracked(row.id, () => saveIntakeRow(projectId, row.id, row.table_key, next))
    );
  }

  /**
   * The one write that CANNOT be optimistic. Every cell in a line is saved
   * against that line's id, so the row has to exist in the database before it
   * can exist on screen — inventing a local id would mean the first thing typed
   * into a new line is written against a row that isn't there.
   */
  async function addLine(card: IntakeCard & { kind: "table" }) {
    const key = tableKey(pack.key, card.key);
    setSaveState("saving");
    try {
      const result = await addIntakeRow(projectId, key);
      if (!result?.ok || !result.id) {
        setSaveState("idle");
        toast.error(result?.message ?? t.toastAddFailed);
        return;
      }
      setRows((prev) => [
        ...prev,
        { id: result.id!, table_key: key, data: {}, sort: prev.length },
      ]);
      setSaveState("saved");
    } catch {
      setSaveState("idle");
      toast.error(t.toastGeneric);
    }
  }

  function removeLine(row: IntakeRow) {
    setRows((prev) => prev.filter((r) => r.id !== row.id));
    setSaveState("saving");
    run(() => deleteIntakeRow(projectId, row.id), {
      onSuccess: () => {
        setSaveState("saved");
        markUnsaved(row.id, false);
      },
      // Put the line back where it was, not on the end: a price list that
      // reshuffles itself because a delete failed is worse than the failure.
      rollback: () => {
        setSaveState("idle");
        setRows((prev) => [...prev, row].sort((a, b) => a.sort - b.sort));
      },
      fallbackError: toastGeneric,
    });
  }

  /* ── one control ───────────────────────────────────────────────────────── */
  function renderField(card: IntakeCard, field: IntakeField) {
    const key = answerKey(pack.key, card.key, field.key);
    const value = answers[key] ?? "";
    const id = `f-${card.key}-${field.key}`;
    const chips = field.kind === "choice" || field.kind === "multi";
    const hint = pick(locale, field.hint ?? "", field.hintAr);
    // No pack fills `placeholderAr` yet, so this resolves to the English
    // placeholder today — but the leak closes the moment one does, and until
    // then `pick` falls back cleanly. `|| undefined` matters: an empty string
    // would render `placeholder=""`, which is not the same as no placeholder.
    const placeholder =
      pick(locale, field.placeholder ?? "", field.placeholderAr) || undefined;

    return (
      <div key={field.key} className={cn("min-w-0", span(field.span))}>
        <ControlLabel
          text={pick(locale, field.label, field.labelAr)}
          lang={isArabicText(locale, field.labelAr) ? "ar" : undefined}
          htmlFor={chips ? undefined : id}
          id={chips ? `${id}-label` : undefined}
          required={field.required}
          requiredLabel={t.required}
        />

        {field.kind === "choice" ? (
          <ChoiceChips
            options={field.options ?? []}
            value={value}
            labelledBy={`${id}-label`}
            locale={locale}
            onPick={(picked) => setAnswer(card.key, field.key, picked)}
          />
        ) : field.kind === "multi" ? (
          <MultiChips
            options={field.options ?? []}
            value={value}
            labelledBy={`${id}-label`}
            locale={locale}
            onChange={(next) => setAnswer(card.key, field.key, next)}
          />
        ) : field.kind === "long" ? (
          <Textarea
            id={id}
            defaultValue={value}
            placeholder={placeholder}
            maxLength={8000}
            lang={field.rtl ? "ar" : undefined}
            dir={field.rtl ? "rtl" : undefined}
            className="min-h-28 text-[calc(15px*var(--text-scale,1))] touch:text-[calc(16px*var(--text-scale,1))]"
            onBlur={(event) => {
              if (event.target.value !== value || unsaved.has(key))
                setAnswer(card.key, field.key, event.target.value);
            }}
          />
        ) : field.kind === "date" ? (
          <DatePicker
            name={id}
            id={id}
            defaultValue={value}
            locale={locale}
            labels={dateLabels}
            onChange={(iso) => setAnswer(card.key, field.key, iso)}
          />
        ) : (
          <Input
            id={id}
            inputMode={field.kind === "number" ? "decimal" : undefined}
            // Business facts (opening hours, prices, a menu line), not the
            // client's own details: browser autofill would only offer the
            // wrong thing. Return says "Done" and closes the keyboard.
            autoComplete="off"
            enterKeyHint="done"
            onKeyDown={doneOnReturn}
            defaultValue={value}
            placeholder={placeholder}
            maxLength={2000}
            lang={field.rtl ? "ar" : undefined}
            dir={field.rtl ? "rtl" : undefined}
            className={cn(
              // h-11 rather than h-9: a touch target on the tablet this is
              // filled in on, and it matches the chips beside it. 16px on
              // touch so iOS doesn't zoom into the field.
              "h-11 text-[calc(15px*var(--text-scale,1))] touch:text-[calc(16px*var(--text-scale,1))]",
              field.kind === "number" && "font-mono tabular-nums"
            )}
            onBlur={(event) => {
              if (event.target.value !== value || unsaved.has(key))
                setAnswer(card.key, field.key, event.target.value);
            }}
          />
        )}

        {hint && (
          <p
            lang={isArabicText(locale, field.hintAr) ? "ar" : undefined}
            className="mt-2 text-[calc(13px*var(--text-scale,1))] leading-relaxed text-muted"
          >
            {hint}
          </p>
        )}
      </div>
    );
  }

  function renderCell(row: IntakeRow, column: IntakeColumn) {
    const id = `c-${row.id}-${column.key}`;
    const cell = row.data[column.key] ?? "";
    const chips = column.kind === "choice" || column.kind === "multi";
    /** Same unfilled-slot fallback as `renderField`'s placeholder. */
    const placeholder =
      pick(locale, column.placeholder ?? "", column.placeholderAr) || undefined;

    return (
      <div key={column.key} className={cn("min-w-0", span(column.span))}>
        <ControlLabel
          text={pick(locale, column.label, column.labelAr)}
          lang={isArabicText(locale, column.labelAr) ? "ar" : undefined}
          htmlFor={chips ? undefined : id}
          id={chips ? `${id}-label` : undefined}
          required={column.required}
          requiredLabel={t.required}
        />
        {column.kind === "choice" ? (
          <ChoiceChips
            options={column.options ?? []}
            value={cell}
            labelledBy={`${id}-label`}
            locale={locale}
            onPick={(picked) => setCell(row, column, picked)}
          />
        ) : column.kind === "multi" ? (
          <MultiChips
            options={column.options ?? []}
            value={cell}
            labelledBy={`${id}-label`}
            locale={locale}
            onChange={(next) => setCell(row, column, next)}
          />
        ) : column.kind === "long" ? (
          <Textarea
            id={id}
            defaultValue={cell}
            placeholder={placeholder}
            maxLength={2000}
            lang={column.rtl ? "ar" : undefined}
            dir={column.rtl ? "rtl" : undefined}
            className="min-h-20 text-[calc(15px*var(--text-scale,1))] touch:text-[calc(16px*var(--text-scale,1))]"
            onBlur={(event) => {
              if (event.target.value !== cell || unsaved.has(row.id))
                setCell(row, column, event.target.value);
            }}
          />
        ) : (
          <Input
            id={id}
            inputMode={column.kind === "number" ? "decimal" : undefined}
            autoComplete="off"
            enterKeyHint="done"
            onKeyDown={doneOnReturn}
            defaultValue={cell}
            placeholder={placeholder}
            maxLength={2000}
            lang={column.rtl ? "ar" : undefined}
            dir={column.rtl ? "rtl" : undefined}
            className={cn(
              "h-11 text-[calc(15px*var(--text-scale,1))] touch:text-[calc(16px*var(--text-scale,1))]",
              column.kind === "number" && "font-mono tabular-nums"
            )}
            onBlur={(event) => {
              if (event.target.value !== cell || unsaved.has(row.id))
                setCell(row, column, event.target.value);
            }}
          />
        )}
      </div>
    );
  }

  /* ── one card ──────────────────────────────────────────────────────────── */
  function renderCard(card: IntakeCard) {
    const title = pick(locale, card.title, card.titleAr);
    const hint = pick(locale, card.hint ?? "", card.hintAr);
    // Tagged only when `pick` actually handed back the Arabic half. An Arabic
    // client on the general pack reads English cards, and `lang="ar"` on those
    // would have a screen reader say them with Arabic phonemes.
    const titleLang = isArabicText(locale, card.titleAr) ? "ar" : undefined;
    const hintLang = isArabicText(locale, card.hintAr) ? "ar" : undefined;

    // A prose panel — the "this is the biggest risk of the phase" warning the
    // recipes section opens with. Carries its own edge colour because the whole
    // point of it is that it is not another question.
    if (card.kind === "note") {
      return (
        <Panel
          key={card.key}
          className={cn(
            "p-5",
            card.tone === "warning" && "border-amber/40 bg-amber/5"
          )}
        >
          <h3 className="flex items-start gap-2.5 text-[calc(16px*var(--text-scale,1))] font-semibold text-ink">
            {card.tone === "warning" && (
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber" aria-hidden />
            )}
            <span lang={titleLang} className="min-w-0">
              {title}
            </span>
          </h3>
          {hint && (
            <p
              lang={hintLang}
              className="mt-3 max-w-[70ch] text-[calc(15px*var(--text-scale,1))] leading-relaxed text-muted"
            >
              {hint}
            </p>
          )}
        </Panel>
      );
    }

    const key = card.kind === "table" ? tableKey(pack.key, card.key) : "";
    const mine = card.kind === "table" ? rows.filter((r) => r.table_key === key) : [];

    return (
      <Panel key={card.key} className="p-5">
        <h3
          lang={titleLang}
          className="text-[calc(17px*var(--text-scale,1))] font-semibold tracking-tight text-ink"
        >
          {title}
        </h3>
        {hint && (
          <p
            lang={hintLang}
            className="mt-2 max-w-[70ch] text-[calc(14px*var(--text-scale,1))] leading-relaxed text-muted"
          >
            {hint}
          </p>
        )}

        {card.kind === "fields" ? (
          <div className="mt-5 grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-12">
            {visibleFields(pack.key, card, answers).map((field) =>
              renderField(card, field)
            )}
          </div>
        ) : (
          <div className="mt-5" data-intake-table>
            {mine.length === 0 ? (
              <p
                lang={
                  card.emptyHint && isArabicText(locale, card.emptyHintAr)
                    ? "ar"
                    : undefined
                }
                className="rounded-md border border-dashed border-line px-4 py-6 text-center text-[calc(14px*var(--text-scale,1))] text-muted"
              >
                {card.emptyHint
                  ? pick(locale, card.emptyHint, card.emptyHintAr)
                  : t.nothingYet}
              </p>
            ) : (
              <ul className="grid gap-3">
                {mine.map((row, index) => (
                  <li
                    key={row.id}
                    className="rounded-md border border-line bg-raised/25 p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <span className="font-mono text-[calc(12px*var(--text-scale,1))] tracking-wider text-faint">
                        {String(index + 1).padStart(2, "0")}
                        {unsaved.has(row.id) && (
                          <span className="ms-2 text-danger">{t.notSaved}</span>
                        )}
                      </span>
                      <RemoveLine
                        label={t.removeLineAria(index + 1, title)}
                        remove={t.remove}
                        armedLabel={t.removeArmed}
                        sheet={{
                          // Isolated: an English card title inside an
                          // Arabic question keeps its own direction.
                          title: t.removeLineTitle(index + 1, isolate(title)),
                          message: t.removeLineMessage,
                          cancel: t.cancel,
                          close: t.close,
                        }}
                        onConfirm={() => removeLine(row)}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-12">
                      {card.columns.map((column) => renderCell(row, column))}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              data-add-line
              onClick={() => addLine(card)}
              className={cn(
                "mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-md border border-dashed border-line-strong px-3 py-3",
                "text-[calc(14px*var(--text-scale,1))] font-medium text-primary-dim",
                "transition-[color,background-color,border-color] duration-150",
                "hover:border-primary hover:bg-primary/5"
              )}
            >
              <Plus className="size-4" aria-hidden />
              <span lang={isArabicText(locale, card.addLabelAr) ? "ar" : undefined}>
                {pick(locale, card.addLabel, card.addLabelAr)}
              </span>
            </button>
          </div>
        )}
      </Panel>
    );
  }

  /* ── the rail ──────────────────────────────────────────────────────────── */
  function railItem(index: number) {
    const s = pack.sections[index];
    const count = perSection.get(s.key);
    const finished = Boolean(count && count.total > 0 && count.done === count.total);
    const active = step === index;
    return (
      <button
        key={s.key}
        type="button"
        aria-current={active ? "step" : undefined}
        onClick={() => goTo(index)}
        className={cn(
          "chrome pressable flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start touch:min-h-11",
          "transition-colors duration-150",
          active ? "bg-raised text-ink" : "text-muted hover:bg-raised/40 hover:text-ink"
        )}
      >
        <span
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded-full border text-[calc(10px*var(--text-scale,1))] font-mono touch:size-6 touch:text-xs",
            finished
              ? "border-primary bg-primary text-primary-ink"
              : active
                ? "border-primary-dim text-primary-dim"
                : "border-line-strong text-faint"
          )}
        >
          {finished ? <Check className="size-3 [stroke-width:3]" aria-hidden /> : s.num}
        </span>
        <span
          lang={isArabicText(locale, s.titleAr) ? "ar" : undefined}
          className="min-w-0 flex-1 truncate text-[calc(14px*var(--text-scale,1))]"
        >
          {pick(locale, s.title, s.titleAr)}
        </span>
        <span
          className={cn(
            "shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] tabular-nums touch:text-xs",
            finished ? "text-primary-dim" : "text-faint"
          )}
        >
          {!count || count.total === 0 ? "—" : `${count.done}/${count.total}`}
        </span>
      </button>
    );
  }

  /* ── the page ──────────────────────────────────────────────────────────── */
  return (
    <div ref={topRef} className="scroll-mt-24">
      {/* ---- Sticky status. The meter, the save state and where you are, kept
          in view for the whole pack — the single biggest thing the old
          all-on-one-page layout lost the moment you scrolled. */}
      <div className="sticky top-[var(--header-h)] z-20 -mx-4 mb-6 md:top-0 border-b border-line bg-bg/95 px-4 py-3 backdrop-blur-md max-md:border-line/70 max-md:bg-surface/80 max-md:backdrop-blur-xl max-md:backdrop-saturate-150 md:-mx-8 md:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {/* `dir="auto"`, like every other staff-typed string in the portal:
              the name has no Arabic column, so on an Arabic page it is a Latin
              run that must keep its own direction — and `truncate` has to clip
              the end of the NAME, not the end of the page. */}
          <p
            dir="auto"
            className="min-w-0 truncate text-[calc(16px*var(--text-scale,1))] font-semibold text-ink"
          >
            {projectName}
          </p>
          <p className="flex items-center gap-2 font-mono text-[calc(12px*var(--text-scale,1))] tabular-nums text-faint">
            {saveState === "saving" ? (
              <>
                <Loader2 className="size-3 animate-spin" aria-hidden />
                {t.saving}
              </>
            ) : unsaved.size > 0 ? (
              <>
                <TriangleAlert className="size-3 shrink-0 text-danger" aria-hidden />
                <span className="text-danger">{t.notSaved}</span>
                <button
                  type="button"
                  onClick={() => persist(resendUnsaved)}
                  className="chrome pressable relative text-ink underline underline-offset-2 touch:after:absolute touch:after:-inset-x-2 touch:after:-inset-y-3.5 touch:after:content-['']"
                >
                  {t.errorRetry}
                </button>
              </>
            ) : saveState === "saved" ? (
              <>
                <Check className="size-3 text-primary-dim" aria-hidden />
                {t.saved}
              </>
            ) : (
              t.savesAsYouGo
            )}
            <span aria-hidden className="text-line-strong">
              ·
            </span>
            {t.answered(progress.pct)}
          </p>
        </div>
        <ProgressMeter
          className="mt-2.5"
          pct={progress.pct}
          done={progress.done}
          total={progress.total}
          label={t.packProgressAria(projectName)}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        {/* ---- The rail. A list on desktop; on narrow screens it collapses to
            the same list inside a details disclosure, so a phone doesn't open
            on nine rows of navigation before the first question. */}
        <nav aria-label={t.sectionsNav} className="lg:sticky lg:top-[9.5rem] lg:self-start">
          <details className="group rounded-lg border border-line bg-surface lg:hidden">
            <summary className="chrome pressable flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[calc(14px*var(--text-scale,1))] text-ink">
              {/* Three elements rather than one template string. Concatenated,
                  the Latin numeral and the bidi-neutral middot take the
                  paragraph's direction and swap to the far side of an Arabic
                  title — the same reason the desktop header below keeps its
                  number in its own span. */}
              <span className="min-w-0 truncate font-medium">
                {section ? (
                  <>
                    <bdi>{section.num}</bdi>
                    <span aria-hidden className="mx-1.5 text-faint">
                      ·
                    </span>
                    <bdi lang={isArabicText(locale, section.titleAr) ? "ar" : undefined}>
                      {pick(locale, section.title, section.titleAr)}
                    </bdi>
                  </>
                ) : (
                  t.reviewTitle
                )}
              </span>
              <span className="shrink-0 font-mono text-[calc(11px*var(--text-scale,1))] text-faint touch:text-xs">
                {t.stepOf(step + 1, reviewStep + 1)}
              </span>
            </summary>
            <div className="grid gap-0.5 border-t border-line p-2">
              {pack.sections.map((_, i) => railItem(i))}
              {reviewRailItem()}
            </div>
          </details>

          <div className="hidden lg:grid lg:gap-0.5">
            <p className="mb-1 px-2.5 font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs uppercase tracking-wider text-faint rtl:font-sans rtl:normal-case rtl:tracking-normal">
              {t.sections}
            </p>
            {pack.sections.map((_, i) => railItem(i))}
            <div className="my-1 border-t border-line" />
            {reviewRailItem()}
          </div>
        </nav>

        <div className="min-w-0">
          {section ? (
            <>
              <header className="mb-5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="font-mono text-[calc(13px*var(--text-scale,1))] tracking-wider text-primary-dim">
                    {section.num}
                  </span>
                  <h2
                    lang={isArabicText(locale, section.titleAr) ? "ar" : undefined}
                    className="text-[calc(22px*var(--text-scale,1))] font-semibold tracking-tight text-ink"
                  >
                    {pick(locale, section.title, section.titleAr)}
                  </h2>
                  <span className="ms-auto shrink-0 rounded-full border border-line px-2.5 py-0.5 font-mono text-[calc(11px*var(--text-scale,1))] text-faint touch:text-xs">
                    {t.weekShort(WEEK_NUM[section.due])}
                  </span>
                </div>
                {(section.blurb || section.blurbAr) && (
                  <p
                    lang={isArabicText(locale, section.blurbAr) ? "ar" : undefined}
                    className="mt-2.5 max-w-[70ch] text-[calc(15px*var(--text-scale,1))] leading-relaxed text-muted"
                  >
                    {pick(locale, section.blurb ?? "", section.blurbAr)}
                  </p>
                )}
                {/* The one-line promise about saving, said once per pack on the
                    first step rather than in a banner above every screen. */}
                {step === 0 && (
                  <p className="mt-2.5 max-w-[70ch] text-[calc(14px*var(--text-scale,1))] leading-relaxed text-faint">
                    {intro}
                  </p>
                )}
              </header>

              <div className="grid gap-4">{section.cards.map(renderCard)}</div>
            </>
          ) : (
            renderReview()
          )}

          {/* ---- Step controls. Always at the bottom of the content column,
              always the same two shapes, so moving through nine sections is one
              muscle memory instead of a hunt for the next heading.

              On a phone the bar is pinned to the bottom of the screen, on top
              of the tab bar (`--tabbar-h` includes the home-indicator inset),
              so Next is under the thumb on every screen of a long section
              rather than at the end of it. It bleeds through the 16px gutter
              like the sticky status at the top, and both are drawn in the
              bars' own material (the tab bar's translucent surface and
              hairline), so they read as chrome rather than as page. While the keyboard is open
              the tab bar is gone and the visible area is short, so the bar
              un-pins and goes back to the end of the section instead of
              covering the field being typed in. */}
          <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5 max-md:sticky max-md:bottom-[var(--tabbar-h)] max-md:z-10 max-md:-mx-4 max-md:mt-6 max-md:border-line/70 max-md:bg-surface/80 max-md:px-4 max-md:py-2 max-md:backdrop-blur-xl max-md:backdrop-saturate-150 max-md:[html[data-kb-open]_&]:static">
            <Button
              size="md"
              disabled={step === 0}
              onClick={() => goTo(step - 1)}
              className={step === 0 ? "invisible" : undefined}
            >
              <ChevronLeft className="size-4 rtl:rotate-180" aria-hidden />
              {t.back}
            </Button>

            <span className="font-mono text-[calc(12px*var(--text-scale,1))] text-faint">
              {t.stepOf(step + 1, reviewStep + 1)}
            </span>

            {step < reviewStep ? (
              <Button variant="primary" size="md" onClick={() => goTo(step + 1)}>
                {step === reviewStep - 1 ? t.goToReview : t.next}
                <ChevronRight className="size-4 rtl:rotate-180" aria-hidden />
              </Button>
            ) : (
              <span className="w-px" />
            )}
          </div>
        </div>
      </div>
    </div>
  );

  /* ── the review step ───────────────────────────────────────────────────── */

  function reviewRailItem() {
    const active = step === reviewStep;
    const allDone = progress.total > 0 && progress.done === progress.total;
    return (
      <button
        type="button"
        aria-current={active ? "step" : undefined}
        onClick={() => goTo(reviewStep)}
        className={cn(
          "chrome pressable flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-start touch:min-h-11",
          "transition-colors duration-150",
          active ? "bg-raised text-ink" : "text-muted hover:bg-raised/40 hover:text-ink"
        )}
      >
        <span
          className={cn(
            "grid size-5 shrink-0 place-items-center rounded-full border",
            sentAt
              ? "border-primary bg-primary text-primary-ink"
              : allDone
                ? "border-primary-dim text-primary-dim"
                : "border-line-strong text-faint"
          )}
        >
          <Send className="size-2.5 rtl:-scale-x-100" aria-hidden />
        </span>
        <span className="min-w-0 flex-1 truncate text-[calc(14px*var(--text-scale,1))]">
          {t.reviewTitle}
        </span>
      </button>
    );
  }

  function renderReview() {
    return (
      <>
        <header className="mb-5">
          <h2 className="text-[calc(22px*var(--text-scale,1))] font-semibold tracking-tight text-ink">
            {t.reviewTitle}
          </h2>
          <p className="mt-2.5 max-w-[70ch] text-[calc(15px*var(--text-scale,1))] leading-relaxed text-muted">
            {t.reviewBlurb}
          </p>
        </header>

        <Panel className="p-5">
          <div className="grid gap-6">
            {DUE_ORDER.map((due) => {
              const group = checks
                .filter((check) => check.due === due)
                .map((check) => {
                  const lost = cardUnsaved(check.cardKey);
                  return { ...check, lost, ok: check.ok && !lost };
                });
              if (group.length === 0) return null;
              return (
                <div key={due}>
                  <p className="mb-2.5 font-mono text-[calc(12px*var(--text-scale,1))] uppercase tracking-wider text-faint rtl:font-sans rtl:normal-case rtl:tracking-normal">
                    {t.weekShort(WEEK_NUM[due])}
                  </p>
                  <ul className="grid">
                    {group.map((check) => (
                      <li
                        key={`${check.sectionKey}-${check.cardKey}`}
                        className="flex items-start gap-3 border-b border-line/60 py-2.5 last:border-b-0"
                      >
                        <span
                          aria-hidden
                          className={cn(
                            "mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full border",
                            check.ok
                              ? "border-primary bg-primary text-primary-ink"
                              : "border-line-strong text-transparent"
                          )}
                        >
                          <Check className="size-2.5 [stroke-width:3]" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => {
                              const i = pack.sections.findIndex(
                                (s) => s.key === check.sectionKey
                              );
                              if (i >= 0) goTo(i);
                            }}
                            className={cn(
                              // A line of text, so on touch an invisible hit
                              // area fills the row's own padding to make it
                              // 44px tall without moving anything.
                              "relative text-start text-[calc(14px*var(--text-scale,1))] underline-offset-2 hover:underline touch:after:absolute touch:after:-inset-y-3 touch:after:inset-x-0 touch:after:content-['']",
                              check.ok ? "text-ink" : "text-muted hover:text-ink"
                            )}
                            lang={isArabicText(locale, check.labelAr) ? "ar" : undefined}
                          >
                            {pick(locale, check.label, check.labelAr)}
                          </button>
                          {check.optional && (
                            <span className="text-[calc(13px*var(--text-scale,1))] text-faint">
                              {" · "}
                              {t.optionalIfApplies}
                            </span>
                          )}
                          {check.lost && (
                            <span className="block text-[calc(13px*var(--text-scale,1))] text-danger">
                              {t.notSaved}
                            </span>
                          )}
                          {/* The amber flag note. `noteAr` is a slot no pack
                              fills yet, so `pick` resolves to the English note
                              today — reading it through `pick` is what makes
                              the Arabic half reachable the moment one lands. */}
                          {check.note && (
                            <span
                              lang={isArabicText(locale, check.noteAr) ? "ar" : undefined}
                              className="block text-[calc(13px*var(--text-scale,1))] text-amber"
                            >
                              {pick(locale, check.note, check.noteAr)}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>

          <div className="mt-6 border-t border-line pt-5">
            {sentAt ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <p className="min-w-0 flex-1 text-[calc(14px*var(--text-scale,1))] leading-relaxed text-muted">
                  <span className="text-primary-dim">
                    {/* Was `formatRelative(sentAt)`, which pinned the time to
                        English and built the sentence "أُرسل 3 days ago." —
                        translated wrapper, untranslated middle. `isolate`
                        because the result lands INSIDE an Arabic sentence and
                        carries a Latin digit, so without FSI/PDI the neutrals
                        around it take the paragraph's direction. */}
                    {t.sentLine(isolate(formatRelativeIn(locale, sentAt, t.justNow)))}
                  </span>{" "}
                  {t.sentAfter}
                </p>
                <Button
                  size="md"
                  className="w-full shrink-0 sm:w-auto"
                  disabled={pending}
                  onClick={() =>
                    run(() => reopenIntake(projectId), {
                      success: t.toastReopened,
                      optimistic: () => setSentAt(null),
                      rollback: () => setSentAt(sentAt),
                      fallbackError: toastGeneric,
                    })
                  }
                >
                  <Undo2 className="size-4 rtl:-scale-x-100" aria-hidden />
                  {t.reopenButton}
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                <p className="min-w-0 flex-1 text-[calc(14px*var(--text-scale,1))] leading-relaxed text-muted">
                  {progress.done === progress.total
                    ? t.sendAllDone
                    : t.sendSomeOpen(progress.total - progress.done)}
                </p>
                <Button
                  variant="primary"
                  size="md"
                  className="w-full shrink-0 sm:w-auto"
                  disabled={pending}
                  onClick={() => {
                    const now = new Date().toISOString();
                    // Never send a pack whose answers are only on this screen.
                    const send = async () => {
                      const resent = await resendUnsaved();
                      return resent?.ok ? submitIntake(projectId) : resent;
                    };
                    run(send, {
                      success: t.toastSent,
                      optimistic: () => setSentAt(now),
                      rollback: () => setSentAt(null),
                      fallbackError: toastGeneric,
                    });
                  }}
                >
                  <Send className="size-4 rtl:-scale-x-100" aria-hidden />
                  {t.sendButton}
                </Button>
              </div>
            )}
          </div>
        </Panel>
      </>
    );
  }
}
