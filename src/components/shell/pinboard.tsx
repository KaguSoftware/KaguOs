"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Pencil, Pin, PinOff, Plus, X } from "lucide-react";
import { pinNote, unpinNote, updateNote } from "@/lib/actions/pinboard";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Dropdown, MultiDropdown } from "@/components/ui/dropdown";
import { MoreButton } from "@/components/ui/sheet";
import { isTouchDevice } from "@/lib/use-touch";
import { useAction } from "@/lib/use-action";
import {
  AUDIENCE_OPTIONS,
  DEFAULT_AUDIENCE,
  DEFAULT_NOTE_COLOR,
  NOTE_COLORS,
  PEOPLE_AUDIENCE,
  audienceChip,
  audienceReaders,
  nextNoteColor,
  noteColorCss,
  type AudienceToken,
  type RosterPerson,
} from "@/lib/pinboard";
import { cn } from "@/lib/utils";
import type { MembersMap, PinboardNote } from "@/lib/types";

const MAX_BODY = 280;
/** Show the counter only once it's close enough to matter. */
const COUNTER_FROM = 40;
/** Names listed in the preview before it collapses to "+N more". */
const PREVIEW_NAMES = 12;

/**
 * The dashboard pinboard: short standing notes — "keep this in mind" — pinned
 * by admins and addressed to one slice of the company.
 *
 * It is NOT a task list. A reminder gets ticked off; a pinned note is context
 * that stays up and is never "done", so it has no state to complete and the
 * only lifecycle it has is being unpinned.
 *
 * Who sees which note is decided by RLS (0066), not here. This component
 * renders what came back, and shows the audience on each note so an admin — who
 * reads every note whatever its audience — can tell which ones are addressed to
 * someone else.
 */
export function Pinboard({
  notes,
  members,
  isAdmin,
  roster,
}: {
  notes: PinboardNote[];
  members: MembersMap;
  isAdmin: boolean;
  /** Everyone the composer can address. Null for non-admins — see getAudienceRoster. */
  roster: RosterPerson[] | null;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const [items, setItems] = useState<PinboardNote[]>(notes);

  // Reconcile during render, not in an effect — an effect commits the stale
  // list first and re-renders, flashing an unpinned note back onto the board
  // for a frame. Same pattern as reminders.tsx and board.tsx.
  const [seen, setSeen] = useState(notes);
  if (seen !== notes) {
    setSeen(notes);
    setItems(notes);
  }

  const [composing, setComposing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [color, setColor] = useState(DEFAULT_NOTE_COLOR);
  const [audience, setAudience] = useState<AudienceToken>(DEFAULT_AUDIENCE);
  const [picked, setPicked] = useState<string[]>([]);

  // Focus the composer on desktop only: on a phone it would raise the keyboard
  // over the note before the person has chosen to type. An effect (not the
  // autoFocus attribute) so the touch check can't cause a hydration mismatch.
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (composing && !isTouchDevice()) bodyRef.current?.focus();
  }, [composing]);

  function openComposer(target: PinboardNote | null) {
    setEditingId(target?.id ?? null);
    setBody(target?.body ?? "");
    // A new note starts on the color after the most recent one, so two notes
    // pinned back to back don't come out the same shade.
    setColor(target?.color ?? nextNoteColor(items[0]?.color));
    setAudience((target?.audience as AudienceToken) ?? DEFAULT_AUDIENCE);
    setPicked(target?.audience_ids ?? []);
    setComposing(true);
  }

  function closeComposer() {
    setComposing(false);
    setEditingId(null);
    setBody("");
  }

  function save() {
    const text = body.trim();
    if (!text) return;
    run(
      () =>
        editingId
          ? updateNote(editingId, text, color, audience, picked)
          : pinNote(text, color, audience, picked),
      {
        success: editingId ? "Note updated." : "Note pinned.",
        onSuccess: () => {
          closeComposer();
          router.refresh();
        },
      }
    );
  }

  function unpin(note: PinboardNote) {
    setItems((prev) => prev.filter((n) => n.id !== note.id));
    run(() => unpinNote(note.id), {
      rollback: () =>
        setItems((prev) =>
          // Back where it was, not at the front — the board is ordered newest
          // first, and a failed unpin that reorders the board looks like a
          // second bug on top of the first.
          [...prev, note].sort((a, b) =>
            b.created_at.localeCompare(a.created_at)
          )
        ),
    });
  }

  // Nothing pinned and no way to pin → the panel is furniture. Render nothing.
  if (items.length === 0 && !isAdmin && !composing) return null;

  const remaining = MAX_BODY - body.trim().length;
  const people = roster ?? [];

  // The live readership. `readers` is who the note is ADDRESSED to; admins read
  // every note regardless, so any admin not already in that set is listed
  // separately rather than folded in — merging them would make "Kagu Learn
  // members" preview 11 people when the trainees number 9.
  const readers = audienceReaders(people, audience, picked);
  const readerIds = new Set(readers.map((r) => r.id));
  const alsoAdmins = people.filter((p) => p.isAdmin && !readerIds.has(p.id));
  const shownNames = readers.slice(0, PREVIEW_NAMES);
  const pickingPeople = audience === PEOPLE_AUDIENCE;

  // Everyone the named list can draw from. Ordered by name (getAudienceRoster
  // sorts), so the menu reads like a roster rather than like insertion order.
  const peopleOptions = people.map((p) => ({
    value: p.id,
    label: p.name,
  }));

  // Each option carries its own size, so the menu answers "how many is that"
  // for all four at once and the choice is informed before it is made.
  //
  // The count goes in `hint` rather than in DropdownOption.count: that field is
  // only rendered by the MultiSelect sibling, so a single-select Dropdown
  // silently drops it. Leading with the number keeps the column scannable.
  const audienceOptions = AUDIENCE_OPTIONS.map((a) => {
    // "Specific people" is sized by what has been ticked so far, so before any
    // pick it has no count to show — a "0 people" on a group that hasn't been
    // chosen yet reads as an empty team rather than an empty selection.
    const n =
      !roster || a.token === PEOPLE_AUDIENCE
        ? null
        : audienceReaders(people, a.token).length;
    return {
      value: a.token,
      label: a.label,
      hint:
        n === null
          ? a.hint
          : `${n} ${n === 1 ? "person" : "people"} · ${a.hint}`,
    };
  });

  return (
    // Phone: no board around the notes. A bordered board holding bordered
    // notes was a card in a card; there the heading sits on the page and the
    // tinted notes are the only tier. Desktop keeps the board.
    <section className="min-w-0 rounded-lg border border-line bg-surface max-md:rounded-none max-md:border-0 max-md:bg-transparent">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-2.5 max-md:border-b-0 max-md:px-0 max-md:pt-0 max-md:pb-2">
        <h2 className="flex items-center gap-1.5 text-[calc(18px*var(--text-scale,1))] font-semibold tracking-tight text-ink">
          <Pin className="size-3.5 text-faint" aria-hidden />
          Pinboard
        </h2>
        {isAdmin && !composing && items.length > 0 && (
          <button
            type="button"
            onClick={() => openComposer(null)}
            className="pressable chrome inline-flex items-center gap-1 text-[calc(12px*var(--text-scale,1))] text-faint transition-colors duration-150 hover:text-ink touch:min-h-11"
          >
            <Plus className="size-3.5" aria-hidden />
            Pin a note
          </button>
        )}
      </header>

      {composing && (
        <div className="border-b border-line px-4 py-3 max-md:mb-3 max-md:px-0 max-md:pt-0">
          <Textarea
            ref={bodyRef}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Something to keep in mind…"
            maxLength={MAX_BODY}
            rows={2}
            aria-label={editingId ? "Edit note" : "New note"}
          />

          <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[calc(11px*var(--text-scale,1))] uppercase tracking-wide text-faint touch:text-xs">
                Color
              </span>
              <div
                role="radiogroup"
                aria-label="Note color"
                // Touch: 28px dots 16px apart, each with an 8px hit ring, so
                // every swatch owns its own 44px and no two rings overlap (at
                // 20px / 6px apart, a dot's right edge picked its neighbour).
                className="flex flex-wrap gap-1.5 touch:gap-4"
              >
                {NOTE_COLORS.map((c) => {
                  const selected = color === c.key;
                  return (
                    <button
                      key={c.key}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={c.label}
                      title={c.label}
                      onClick={() => setColor(c.key)}
                      style={{ backgroundColor: c.css }}
                      className={cn(
                        "relative flex size-5 items-center justify-center rounded-full transition-transform duration-150 ease-mac hover:scale-110 touch:size-7 touch:after:absolute touch:after:-inset-2 touch:after:content-['']",
                        selected &&
                          "ring-2 ring-ink ring-offset-2 ring-offset-surface"
                      )}
                    >
                      {selected && (
                        <Check className="size-2.5 text-primary-ink touch:size-3.5" aria-hidden />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="pinboard-audience"
                className="text-[calc(11px*var(--text-scale,1))] uppercase tracking-wide text-faint touch:text-xs"
              >
                Shows to
              </label>
              <Dropdown
                id="pinboard-audience"
                value={audience}
                onChange={(v) => setAudience(v as AudienceToken)}
                options={audienceOptions}
                className="max-w-xs"
              />

              {/* The named list. Rendered only for its own audience, and the
                  picks are KEPT when you switch away and back — re-ticking six
                  people because you glanced at another option would be its own
                  small punishment. The server drops them for group audiences
                  regardless, so nothing stale can be saved. */}
              {pickingPeople && roster && (
                <MultiDropdown
                  id="pinboard-people"
                  label="People this note is for"
                  options={peopleOptions}
                  values={picked}
                  onChange={setPicked}
                  placeholder="Choose people…"
                  summaryNoun="people"
                  className="max-w-xs"
                />
              )}

              {/* The readership, by name. A count alone still leaves "who is
                  actually in Kagu Work?" to memory, and the whole risk of an
                  audience picker is being confidently wrong about that. */}
              {roster && (
                <div className="mt-1 rounded-md border border-line bg-raised/40 px-2.5 py-2">
                  <p className="text-[calc(11px*var(--text-scale,1))] text-muted touch:text-xs">
                    <span className="font-mono text-ink">{readers.length}</span>
                    {readers.length === 1 ? " person" : " people"} will see this
                  </p>
                  {readers.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                      {shownNames.map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex items-center gap-1 text-[calc(11px*var(--text-scale,1))] text-muted touch:text-xs"
                        >
                          <span
                            aria-hidden
                            style={{ backgroundColor: p.color }}
                            className="size-1.5 shrink-0 rounded-full"
                          />
                          {p.name.split(" ")[0]}
                        </span>
                      ))}
                      {readers.length > shownNames.length && (
                        <span className="text-[calc(11px*var(--text-scale,1))] text-faint touch:text-xs">
                          +{readers.length - shownNames.length} more
                        </span>
                      )}
                    </div>
                  )}
                  {alsoAdmins.length > 0 && (
                    <p className="mt-1.5 text-[calc(11px*var(--text-scale,1))] text-faint touch:text-xs">
                      {alsoAdmins.length} admin
                      {alsoAdmins.length === 1 ? "" : "s"} also read every note.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={cn(
                  "font-mono text-[calc(11px*var(--text-scale,1))] touch:text-xs",
                  remaining < 0 ? "text-danger" : "text-faint"
                )}
              >
                {remaining <= COUNTER_FROM ? `${remaining} left` : ""}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={closeComposer}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={save}
                  // A named-list note with nobody named is refused by the
                  // action and by the 0067 constraint; disabling here means the
                  // composer says so before the round-trip rather than after.
                  disabled={
                    !body.trim() ||
                    pending ||
                    (pickingPeople && picked.length === 0)
                  }
                >
                  {editingId ? "Save" : "Pin it"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        composing ? null : (
          <button
            type="button"
            onClick={() => openComposer(null)}
            className="pressable chrome flex w-full items-center justify-center gap-2 px-4 py-6 text-[calc(13px*var(--text-scale,1))] text-faint transition-colors duration-150 hover:text-muted max-md:rounded-lg max-md:border max-md:border-line"
          >
            <Plus className="size-3.5" aria-hidden />
            Pin a note the team shouldn’t forget
          </button>
        )
      ) : (
        <ul className="grid gap-2 p-3 max-md:p-0 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((note) => {
            const css = noteColorCss(note.color);
            const chip = audienceChip(
              note.audience,
              note.audience_ids?.length ?? 0
            );
            const author = note.created_by ? members[note.created_by] : null;
            return (
              <li
                key={note.id}
                style={{
                  borderColor: `color-mix(in oklch, ${css} 30%, transparent)`,
                  backgroundColor: `color-mix(in oklch, ${css} 12%, transparent)`,
                }}
                className="group relative flex min-w-0 flex-col gap-2 rounded-lg border p-3"
              >
                <p className="min-w-0 whitespace-pre-wrap break-words text-[calc(13px*var(--text-scale,1))] text-ink">
                  {note.body}
                </p>

                <div className="mt-auto flex flex-wrap items-center gap-x-2 gap-y-1">
                  {/* The pin dot carries the note's color at full strength —
                      the tinted fill behind it is deliberately too weak to
                      identify a hue on its own. */}
                  <span
                    aria-hidden
                    style={{ backgroundColor: css }}
                    className="size-1.5 shrink-0 rounded-full"
                  />
                  {chip && (
                    <span
                      style={{
                        color: css,
                        borderColor: `color-mix(in oklch, ${css} 35%, transparent)`,
                      }}
                      className="inline-flex min-w-0 items-center rounded-full border px-1.5 py-px text-[calc(10px*var(--text-scale,1))] touch:text-xs"
                    >
                      <span className="truncate">{chip}</span>
                    </span>
                  )}
                  {author && (
                    <span className="truncate text-[calc(10px*var(--text-scale,1))] text-faint touch:text-xs">
                      {author.name.split(" ")[0]}
                    </span>
                  )}
                  {/* Touch has no hover to reveal the corner controls, so Edit
                      and Unpin live behind one ⋯ at the end of this line
                      (negative margins keep the 44px button from growing the
                      note). Unpin stays one tap from there. */}
                  {isAdmin && (
                    <MoreButton
                      className="-my-2.5 -me-2 ms-auto hidden touch:inline-flex"
                      label={`Actions for note: ${note.body.length > 60 ? `${note.body.slice(0, 60)}…` : note.body}`}
                      title={note.body.length > 60 ? `${note.body.slice(0, 60)}…` : note.body}
                      actions={[
                        { label: "Edit", icon: <Pencil />, onSelect: () => openComposer(note) },
                        {
                          label: "Unpin",
                          icon: <PinOff />,
                          destructive: true,
                          onSelect: () => unpin(note),
                        },
                      ]}
                    />
                  )}
                </div>

                {isAdmin && (
                  // Desktop: the controls sit in the corner and fade in on
                  // hover. Touch uses the ⋯ in the meta line above instead.
                  <div className="absolute end-1.5 top-1.5 flex items-center gap-0.5 opacity-0 transition-opacity duration-150 focus-within:opacity-100 group-hover:opacity-100 touch:hidden">
                    <button
                      type="button"
                      onClick={() => openComposer(note)}
                      title="Edit note"
                      aria-label="Edit note"
                      className="pressable chrome grid place-items-center rounded p-1 text-faint transition-colors hover:text-ink"
                    >
                      <Pencil className="size-3" aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={() => unpin(note)}
                      title="Unpin note"
                      aria-label="Unpin note"
                      className="pressable chrome grid place-items-center rounded p-1 text-faint transition-colors hover:text-danger"
                    >
                      <X className="size-3" aria-hidden />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
