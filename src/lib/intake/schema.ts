/**
 * Which week of the build an answer unblocks. This is the pack's whole priority
 * system, and it's honest rather than decorative: week-1 answers are the ones
 * with nothing to build without, so a client who fills only those has already
 * done the part that matters.
 */
export type IntakeDue = "week1" | "week2" | "week3";

export const DUE_ORDER: IntakeDue[] = ["week1", "week2", "week3"];

export type IntakeChoice = { value: string; label: string; labelAr?: string };

export type IntakeFieldKind =
  | "text"
  | "long"
  | "date"
  | "number"
  | "choice"
  /** Many-of-N as chips. Stored as the picked values joined with a comma. */
  | "multi";

export type IntakeField = {
  key: string;
  label: string;
  labelAr?: string;
  kind: IntakeFieldKind;
  placeholder?: string;
  /**
   * The placeholder in Arabic. It is optional like every other `*Ar`, but
   * unlike the labels it is almost entirely UNFILLED: 101 placeholders across
   * the two packs, none of them written in Arabic yet. That is why an Arabic
   * client on the otherwise fully-bilingual touch-padel pack still sees
   * "Cappuccino" and "All courts" greyed into the boxes. The slot exists so the
   * form can `pick` it today and start showing Arabic the moment someone writes
   * the words; writing them is a content job, not a code one.
   */
  placeholderAr?: string;
  hint?: string;
  hintAr?: string;
  /** Counts toward the completion meter. Everything else is genuinely optional. */
  required?: boolean;
  /** Columns out of 12 on desktop; the whole row on mobile. */
  span?: number;
  /** The value typed here is Arabic — render the input right-to-left. */
  rtl?: boolean;
  /** `choice` and `multi` only. */
  options?: IntakeChoice[];
  /**
   * Show this field only while another field IN THE SAME CARD holds one of
   * these values. A hidden field is never required — see `visibleFields`.
   */
  showWhen?: { key: string; values: string[] };
};

export type IntakeColumn = {
  key: string;
  label: string;
  labelAr?: string;
  kind: "text" | "long" | "number" | "choice" | "multi";
  placeholder?: string;
  /** Same gap as `IntakeField.placeholderAr`: the slot exists, nobody has filled it. */
  placeholderAr?: string;
  /** A row counts as complete only once every required column is filled. */
  required?: boolean;
  span?: number;
  rtl?: boolean;
  options?: IntakeChoice[];
};

type CardBase = {
  key: string;
  title: string;
  titleAr?: string;
  hint?: string;
  hintAr?: string;
  due: IntakeDue;
  /**
   * A pick that isn't wrong but that the team has to know about — "waiting on
   * the accountant", "needs help choosing". Shown next to the check as a note
   * rather than failing it: the question IS answered, the answer just carries
   * a follow-up.
   *
   * `note` is staff-written English and the client reads it too, in amber, in
   * the review checklist right where they decide whether to send. `noteAr` is
   * what they should read instead — and like `placeholderAr` it is a slot with
   * nothing in it yet: all eleven flag notes in the two packs are English-only.
   */
  flag?: { key: string; values: string[]; note: string; noteAr?: string };
};

export type IntakeCard = CardBase &
  (
    | { kind: "fields"; fields: IntakeField[] }
    | {
        kind: "table";
        addLabel: string;
        addLabelAr?: string;
        columns: IntakeColumn[];
        /** 0 = the table is optional and never moves the meter. */
        minRows?: number;
        /** Shown in place of the rows when there are none yet. */
        emptyHint?: string;
        emptyHintAr?: string;
      }
    /**
     * Prose with nothing to fill in — the "read this before you start" panel
     * the recipes section opens with. Never appears in the checklist, because a
     * warning you cannot answer is not an outstanding item.
     */
    | { kind: "note"; tone?: "warning" }
  );

export type IntakeSection = {
  key: string;
  num: string;
  title: string;
  titleAr?: string;
  blurb?: string;
  blurbAr?: string;
  due: IntakeDue;
  cards: IntakeCard[];
};

export type IntakePackDef = {
  key: string;
  /** Shown in the admin picker and at the top of the pack. */
  name: string;
  /** One line describing who this pack is for. */
  summary: string;
  sections: IntakeSection[];
};
