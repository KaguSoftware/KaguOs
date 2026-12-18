"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { LinkPending, isPlainClick, usePendingPush } from "@/components/shell/route-progress";
import { Check, ChevronRight, MessageCircle, Phone, Smile, X } from "lucide-react";
import { updateMyStatus } from "@/lib/actions/account";
import { Input } from "@/components/ui/input";
import { EmojiPicker } from "@/components/ui/emoji-picker";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { useAction } from "@/lib/use-action";
import { useLivePresence, type LiveState } from "@/lib/use-live-presence";
import { useScrollLock } from "@/lib/use-scroll-lock";
import { useIsTouch } from "@/lib/use-touch";
import { buttonClasses, cn, formatRelative } from "@/lib/utils";
import {
  STATUS_KINDS,
  STATUS_PRESETS,
  type StatusKind,
  type PresencePerson,
} from "@/lib/types";

/** Preset chips, in editor order. `none` is the explicit "Clear" affordance. */
const PRESET_CHIPS = STATUS_KINDS.filter((k) => k !== "none" && k !== "custom");

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** Duration shortcuts: label + ms. 0 = open-ended. A custom value is allowed
 *  alongside these (the "+" chip) — the server validates a RANGE, not this set. */
const DURATIONS: { label: string; ms: number }[] = [
  { label: "Open", ms: 0 },
  { label: "30m", ms: 30 * MINUTE_MS },
  { label: "1h", ms: HOUR_MS },
  { label: "2h", ms: 2 * HOUR_MS },
  { label: "12h", ms: 12 * HOUR_MS },
];

/** Server-side bounds, mirrored so the UI can't offer an invalid value. */
const CUSTOM_MAX_MS = 7 * 24 * HOUR_MS;

/** Digits only, capped at `max` characters — keeps the h/m fields numeric
 *  without a native number spinner (the app uses custom controls throughout). */
function digits(value: string, max: number): string {
  return value.replace(/\D/g, "").slice(0, max);
}

/** "3h 30m" / "45m" / "2h" — the custom chip's label and the a11y name. */
function formatDuration(ms: number): string {
  const mins = Math.round(ms / MINUTE_MS);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** A status whose expiry has passed reads as no status — no write needed. */
function isExpired(until: string | null, now: number) {
  return until !== null && Date.parse(until) <= now;
}

/** "· 40m left" / "· 2h left" — compact remaining time, or null past a day. */
function remainingLabel(until: string | null, now: number): string | null {
  if (!until) return null;
  const ms = Date.parse(until) - now;
  if (ms <= 0 || ms > 24 * 60 * 60 * 1000) return null;
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}m left`;
  return `${Math.round(mins / 60)}h left`;
}

/** The status label (note wins over preset label), or null if no status. */
function statusText(p: PresencePerson, now: number): string | null {
  if (p.status_kind === "none" || isExpired(p.status_until, now)) return null;
  if (p.status_text) return p.status_text;
  if (p.status_kind === "custom") return null; // custom with only an emoji
  return STATUS_PRESETS[p.status_kind].label;
}

/** The emoji for a live (non-expired) status, else null. */
function statusEmoji(p: PresencePerson, now: number): string | null {
  if (p.status_kind === "none" || isExpired(p.status_until, now)) return null;
  return p.status_emoji || STATUS_PRESETS[p.status_kind]?.emoji || null;
}

const DOT: Record<LiveState, string> = {
  online: "bg-primary",
  away: "bg-amber",
  offline: "bg-line-strong",
};

/**
 * One teammate row — an avatar carrying two independent signals (a status emoji
 * badge and a live presence dot), the name, a truncating status/last-seen line,
 * and a quiet "reachable" phone glyph. `onClick` (my row only) opens the editor.
 */
function PresenceRow({
  person,
  live,
  now,
  onClick,
  label,
  active,
}: {
  person: PresencePerson;
  live: LiveState;
  now: number;
  onClick?: () => void;
  /** Overrides the name line (e.g. "You"). */
  label?: string;
  /** My row, editor open — highlight it. */
  active?: boolean;
}) {
  const emoji = statusEmoji(person, now);
  const text = statusText(person, now);
  const remaining = remainingLabel(person.status_until, now);
  const interactive = Boolean(onClick);
  const Tag = interactive ? "button" : "div";

  // The sub-line carries the status (or a presence fallback when none is set).
  const sub =
    text ?? (live === "online" ? "Online" : live === "away" ? "Away" : "Offline");

  // Last-seen is ALWAYS shown, in its own right-aligned meta column — so it
  // never competes with the status text for width. "now" when live, else the
  // relative time, else nothing to show.
  const lastSeen =
    live === "online"
      ? "now"
      : person.last_seen_at
        ? formatRelative(person.last_seen_at, new Date(now))
        : null;

  return (
    <Tag
      type={interactive ? "button" : undefined}
      onClick={onClick}
      aria-label={interactive ? "Edit your status" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left",
        interactive &&
          "transition-colors duration-150 ease-mac hover:bg-raised focus-visible:bg-raised focus-visible:outline-none",
        active && "bg-raised"
      )}
    >
      <span className="relative shrink-0" aria-hidden>
        <span
          style={{ color: person.color }}
          className="flex size-8 items-center justify-center rounded-full border border-line-strong bg-raised text-[calc(11px*var(--text-scale,1))] font-semibold"
        >
          {initials(person.name)}
        </span>
        {/* Live presence dot — top-right. */}
        <span
          className={cn(
            "absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-surface transition-colors duration-300 ease-mac",
            DOT[live]
          )}
        />
        {/* Status emoji badge — bottom-left, only when a status is set. */}
        {emoji && (
          <span className="absolute -bottom-1 -left-1 grid size-4 place-items-center rounded-full border border-line bg-surface text-[calc(9px*var(--text-scale,1))] leading-none">
            {emoji}
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span
            style={{ color: person.color }}
            className="truncate text-[calc(13px*var(--text-scale,1))] font-medium"
          >
            {label ?? person.name}
          </span>
          {person.available_to_call && (
            <Phone
              className="size-3 shrink-0 text-primary-dim"
              aria-label="Available to call"
            />
          )}
        </span>
        <span className="block truncate text-xs text-faint" title={text ?? undefined}>
          {sub}
        </span>
      </span>

      {/* Meta column — always-on last-seen, plus a ticking "Xm left" when timed. */}
      <span className="flex shrink-0 flex-col items-end gap-0.5 self-center">
        {lastSeen && (
          <span className="whitespace-nowrap font-mono text-[calc(10px*var(--text-scale,1))] text-faint">
            {lastSeen}
          </span>
        )}
        {remaining && (
          <span className="whitespace-nowrap font-mono text-[calc(10px*var(--text-scale,1))] text-muted">
            {remaining}
          </span>
        )}
      </span>
    </Tag>
  );
}

/** The editor's working draft — composed locally, committed on Save. */
type Draft = {
  kind: StatusKind;
  emoji: string;
  note: string;
  call: boolean;
  durationMs: number;
};

type SetFields = {
  kind: StatusKind;
  emoji?: string | null;
  text?: string | null;
  call: boolean;
  durationMs: number;
};

type EditorProps = {
  /**
   * Controlled. Keep the editor mounted and flip this, so the touch sheet can
   * animate out; give it a fresh `key` on every open so the draft starts from
   * the saved status again (see StatusButton).
   */
  open: boolean;
  me: PresencePerson;
  now: number;
  pending: boolean;
  onSet: (fields: SetFields) => void;
  onClose: () => void;
};

/** The saved status, read back into a Draft — the baseline we diff for dirty. */
function draftFromMe(me: PresencePerson, now: number): Draft {
  const expired = isExpired(me.status_until, now);
  const kind = expired ? "none" : me.status_kind;
  const remainingMs = me.status_until && !expired ? Date.parse(me.status_until) - now : 0;
  // Round the REMAINING time to whole minutes and keep it as-is. This used to
  // snap to the nearest preset chip, which a custom duration makes wrong: save
  // "3h 30m", reopen, and it would read back as "2h" — the editor would both
  // lie about your status and look un-dirty while holding a different value.
  const durationMs =
    remainingMs > 0 ? Math.round(remainingMs / MINUTE_MS) * MINUTE_MS : 0;
  return {
    kind,
    emoji: kind === "none" ? "" : (me.status_emoji ?? ""),
    note: kind === "none" ? "" : (me.status_text ?? ""),
    call: me.available_to_call,
    durationMs,
  };
}

/** A PresencePerson synthesized from a draft, so the preview row reflects edits live. */
function previewPerson(me: PresencePerson, draft: Draft, now: number): PresencePerson {
  const hasStatus = draft.kind !== "none";
  const emoji = hasStatus
    ? draft.emoji.trim() || STATUS_PRESETS[draft.kind].emoji || null
    : null;
  return {
    ...me,
    status_kind: draft.kind,
    status_emoji: emoji,
    status_text: hasStatus ? draft.note.trim() || null : null,
    available_to_call: draft.call,
    status_until: hasStatus && draft.durationMs > 0
      ? new Date(now + draft.durationMs).toISOString()
      : null,
  };
}

function draftsEqual(a: Draft, b: Draft): boolean {
  return (
    a.kind === b.kind &&
    a.emoji.trim() === b.emoji.trim() &&
    a.note.trim() === b.note.trim() &&
    a.call === b.call &&
    a.durationMs === b.durationMs
  );
}

/**
 * The status editor. A DRAFT is composed locally — presets, emoji + note,
 * duration, and call toggle all mutate draft state, and the live preview row
 * reflects it instantly — then committed once with Save (not per-tap).
 *
 * Two shells around the same fields:
 * - Pointer (desktop): a centred modal. Frosted, macOS pop-in, portaled out of
 *   the sidebar's stacking context, Esc / backdrop to dismiss.
 * - Touch: a bottom sheet (ui/sheet.tsx) with a grabber and swipe-down, and
 *   Clear · Cancel · Save as full-size buttons in its footer. It portals to
 *   <body> as well, which the phone needs: StatusButton sits in the nav bar,
 *   whose backdrop-filter would trap a fixed child.
 * Both lock the page behind with useScrollLock (the sheet does it itself).
 */
function StatusModal({ open, me, now, pending, onSet, onClose }: EditorProps) {
  const touch = useIsTouch();
  const baseline = draftFromMe(me, now);
  const [draft, setDraft] = useState<Draft>(baseline);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  useScrollLock(open && !touch);
  useEffect(() => {
    if (!open || touch) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, touch, onClose]);

  const active = draft.kind !== "none";
  const dirty = !draftsEqual(draft, baseline);

  // A duration that isn't one of the shortcut chips is a custom one. The panel
  // starts open when the saved status already carries such a value, so
  // reopening the editor shows what's actually set rather than an empty row.
  const isCustomDuration =
    draft.durationMs > 0 && !DURATIONS.some((d) => d.ms === draft.durationMs);
  const [customOpen, setCustomOpen] = useState(isCustomDuration);
  const [customH, setCustomH] = useState(() =>
    isCustomDuration ? String(Math.floor(draft.durationMs / HOUR_MS)) : ""
  );
  const [customM, setCustomM] = useState(() =>
    isCustomDuration
      ? String(Math.round((draft.durationMs % HOUR_MS) / MINUTE_MS))
      : ""
  );
  const customMs = Math.min(
    (Number(customH) || 0) * HOUR_MS + (Number(customM) || 0) * MINUTE_MS,
    CUSTOM_MAX_MS
  );

  function pickPreset(kind: StatusKind) {
    // Adopt the preset's call default only when switching INTO a new preset.
    set({
      kind,
      emoji: "",
      note: draft.kind === kind ? draft.note : "",
      call: draft.kind === kind ? draft.call : STATUS_PRESETS[kind].callDefault,
    });
  }

  function save() {
    const e = draft.emoji.trim();
    const n = draft.note.trim();
    // A custom status (or any) with neither emoji nor note nor preset = clear.
    const kind = draft.kind;
    onSet({
      kind,
      emoji: kind === "none" ? null : e || null,
      text: kind === "none" ? null : n || null,
      call: draft.call,
      durationMs: kind === "none" ? 0 : draft.durationMs,
    });
    onClose();
  }

  function clearDraft() {
    setCustomOpen(false);
    setCustomH("");
    setCustomM("");
    set({ kind: "none", emoji: "", note: "", durationMs: 0 });
  }

  // The editor itself, shared by both shells. `touch:` variants size it for a
  // finger (44px chips, the duration row stacked under its label); they only
  // ever apply inside the sheet, since touch always gets the sheet.
  const fields = (
    <>
      {/* Live preview — how your row will read to the team, updating as you edit. */}
      <div className="rounded-lg border border-line bg-surface/60 p-1">
        <PresenceRow person={previewPerson(me, draft, now)} live="online" now={now} label="You" />
      </div>

      {/* Presets. Touch (the sheet): an iOS grouped list, one row per status
          with its emoji leading and a check on the selected one; a 3×3 grid
          of identical tiles read as decoration rather than a choice.
          Desktop keeps the compact grid in its modal. */}
      {touch ? (
        <ListGroup header="Status">
          {PRESET_CHIPS.map((kind) => {
            const selected = draft.kind === kind;
            return (
              <ListCell
                key={kind}
                onClick={() => pickPreset(kind)}
                leading={
                  <span className="w-6 text-center text-xl leading-none" aria-hidden>
                    {STATUS_PRESETS[kind].emoji}
                  </span>
                }
                title={STATUS_PRESETS[kind].label}
                trailing={
                  selected ? (
                    <>
                      <Check className="size-5 text-primary-dim" aria-hidden />
                      <span className="sr-only">Selected</span>
                    </>
                  ) : undefined
                }
              />
            );
          })}
        </ListGroup>
      ) : (
      <div>
        <p className="mb-2 text-[calc(11px*var(--text-scale,1))] font-medium uppercase tracking-wide text-faint">
          Status
        </p>
        <div className="grid grid-cols-3 gap-2">
          {PRESET_CHIPS.map((kind) => {
            const selected = draft.kind === kind;
            return (
              <button
                key={kind}
                type="button"
                onClick={() => pickPreset(kind)}
                aria-pressed={selected}
                className={cn(
                  "chrome flex flex-col items-center gap-1.5 rounded-lg border px-2 py-3 text-center",
                  "transition-[background-color,border-color,transform] duration-150 ease-mac",
                  "active:scale-[0.97]",
                  selected
                    ? "border-primary/50 bg-primary/10 text-ink"
                    : "border-line text-muted hover:border-line-strong hover:bg-raised/50 hover:text-ink"
                )}
              >
                <span className="text-xl leading-none" aria-hidden>
                  {STATUS_PRESETS[kind].emoji}
                </span>
                <span className="text-[calc(12px*var(--text-scale,1))] font-medium touch:text-[calc(13px*var(--text-scale,1))]">
                  {STATUS_PRESETS[kind].label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* Custom emoji + note — typing here promotes the draft to a custom status. */}
      <div>
        <p className="mb-2 text-[calc(11px*var(--text-scale,1))] font-medium uppercase tracking-wide text-faint">
          Or write your own
        </p>
        <div className="flex items-center gap-2">
          {/* Was a bare 4-char text input — the last un-typed control in the
              app, and the worst field to type into on a phone. The grid
              carries every preset emoji plus the ones people actually reach
              for; anything else still arrives via the OS emoji keyboard
              into the note field beside it. */}
          <EmojiPicker
            value={draft.emoji}
            onChange={(emoji) =>
              set({
                emoji,
                kind: draft.kind === "none" ? "custom" : draft.kind,
              })
            }
          />
          {/* Never auto-focused: on a phone that would raise the keyboard over
              the presets most people came for. */}
          <Input
            value={draft.note}
            maxLength={80}
            placeholder="What's up?"
            aria-label="Custom status note"
            enterKeyHint="done"
            onChange={(e) =>
              set({
                note: e.target.value,
                kind: draft.kind === "none" ? "custom" : draft.kind,
              })
            }
            onKeyDown={(e) => {
              if (e.key === "Enter" && dirty) {
                e.preventDefault();
                save();
              }
            }}
          />
        </div>
      </div>

      {/* Refinements — only meaningful once a status is set. */}
      {active && (
        <div className="space-y-3 border-t border-line pt-4">
          <div className="flex items-center gap-3 touch:flex-col touch:items-stretch touch:gap-2">
            <span className="w-16 shrink-0 text-[calc(13px*var(--text-scale,1))] text-muted touch:w-auto">Clear in</span>
            <div className="flex flex-1 flex-wrap gap-1.5 touch:grid touch:grid-cols-3 touch:gap-2">
              {DURATIONS.map((d) => {
                const selected = d.ms === draft.durationMs;
                return (
                  <button
                    key={d.ms}
                    type="button"
                    onClick={() => {
                      setCustomOpen(false);
                      set({ durationMs: d.ms });
                    }}
                    aria-pressed={selected}
                    className={cn(
                      "chrome pressable rounded-md border px-2.5 py-1 font-mono text-[calc(12px*var(--text-scale,1))]",
                      "transition-colors duration-150 ease-mac",
                      "touch:min-h-11 touch:min-w-11 touch:px-3 touch:text-[calc(14px*var(--text-scale,1))]",
                      selected
                        ? "border-primary/50 bg-primary/10 text-ink"
                        : "border-line text-muted hover:border-line-strong hover:text-ink"
                    )}
                  >
                    {d.label}
                  </button>
                );
              })}
              {/* Custom duration. Shows the chosen value once set, so a
                  custom pick reads like the presets rather than hiding
                  behind a "+" that gives no clue what's selected. */}
              <button
                type="button"
                onClick={() => setCustomOpen((v) => !v)}
                aria-pressed={isCustomDuration}
                aria-expanded={customOpen}
                aria-label={
                  isCustomDuration
                    ? `Custom duration: ${formatDuration(draft.durationMs)}`
                    : "Set a custom duration"
                }
                className={cn(
                  "chrome pressable rounded-md border px-2.5 py-1 font-mono text-[calc(12px*var(--text-scale,1))]",
                  "transition-colors duration-150 ease-mac",
                  "touch:min-h-11 touch:px-3 touch:text-[calc(14px*var(--text-scale,1))]",
                  isCustomDuration || customOpen
                    ? "border-primary/50 bg-primary/10 text-ink"
                    : "border-line text-muted hover:border-line-strong hover:text-ink"
                )}
              >
                {isCustomDuration ? formatDuration(draft.durationMs) : "Custom"}
              </button>
            </div>
          </div>

          {customOpen && (
            <div
              className="flex items-center gap-2 pl-19 touch:pl-0"
              // Enter commits the duration, matching the note field. Without
              // it the only way out of these inputs is a mouse.
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !customMs) return;
                e.preventDefault();
                set({ durationMs: customMs });
                setCustomOpen(false);
              }}
            >
              {/* Plain controlled Inputs, not NumberInput — that one is an
                  uncontrolled form field that normalizes to decimals on
                  blur ("3" → "3.00"), which is wrong for hours/minutes. */}
              <Input
                value={customH}
                onChange={(e) => setCustomH(digits(e.target.value, 3))}
                inputMode="numeric"
                enterKeyHint="done"
                placeholder="0"
                aria-label="Hours"
                className="w-14 text-center font-mono touch:w-16"
              />
              <span className="text-[calc(12px*var(--text-scale,1))] text-faint">h</span>
              <Input
                value={customM}
                onChange={(e) => setCustomM(digits(e.target.value, 2))}
                inputMode="numeric"
                enterKeyHint="done"
                placeholder="0"
                aria-label="Minutes"
                className="w-14 text-center font-mono touch:w-16"
              />
              <span className="text-[calc(12px*var(--text-scale,1))] text-faint">m</span>
              <Button
                type="button"
                size={touch ? "md" : "sm"}
                variant="outline"
                className="touch:ms-auto"
                disabled={!customMs}
                onClick={() => {
                  if (!customMs) return;
                  set({ durationMs: customMs });
                  setCustomOpen(false);
                }}
              >
                Set
              </Button>
            </div>
          )}

          <button
            type="button"
            onClick={() => set({ call: !draft.call })}
            aria-pressed={draft.call}
            className={cn(
              "chrome pressable flex w-full items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[calc(13px*var(--text-scale,1))]",
              "transition-colors duration-150 ease-mac",
              "touch:min-h-12 touch:text-[calc(15px*var(--text-scale,1))]",
              draft.call
                ? "border-primary/50 bg-primary/10 text-ink"
                : "border-line text-muted hover:border-line-strong hover:text-ink"
            )}
          >
            <Phone className="size-4 shrink-0" aria-hidden />
            <span className="font-medium">Available to call</span>
            <span className="ml-auto text-[calc(11px*var(--text-scale,1))] text-faint touch:text-[calc(13px*var(--text-scale,1))]">
              {draft.call ? "On" : "Off"}
            </span>
            <span
              className={cn(
                "relative h-5 w-9 rounded-full transition-colors duration-150 ease-mac",
                draft.call ? "bg-primary" : "bg-line-strong"
              )}
              aria-hidden
            >
              <span
                className={cn(
                  "absolute top-0.5 size-4 rounded-full bg-surface transition-[left] duration-150 ease-mac",
                  draft.call ? "left-4.5" : "left-0.5"
                )}
              />
            </span>
          </button>
        </div>
      )}
    </>
  );

  if (touch) {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        title="Set your status"
        className="md:max-w-sm"
        footer={
          // Clear (when a status exists) · Cancel · Save, all 44px. Cancel is
          // the sheet's visible way out, next to swipe and the backdrop.
          <div className="flex items-center gap-2">
            {active && (
              <button
                type="button"
                onClick={clearDraft}
                className="chrome pressable min-h-11 shrink-0 rounded-md px-2 text-[calc(15px*var(--text-scale,1))] text-faint active:text-danger"
              >
                Clear
              </button>
            )}
            <Button
              type="button"
              variant="outline"
              className="flex-1 text-base"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              className="flex-1 text-base"
              disabled={pending || !dirty}
              onClick={save}
            >
              Save
            </Button>
          </div>
        }
      >
        <div className="space-y-5 pb-1">{fields}</div>
      </Sheet>
    );
  }

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Set your status"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-bg/70 backdrop-blur-sm motion-safe:animate-[overlay-in_150ms_var(--ease-mac)_both]"
      />

      {/* Card */}
      <div className="relative flex max-h-[90vh] w-full max-w-sm origin-center flex-col animate-pop-in rounded-xl border border-line-strong bg-raised/90 shadow-2xl backdrop-blur-md">
        <div className="flex items-center justify-between px-5 pb-3 pt-5">
          <h2 className="text-[calc(15px*var(--text-scale,1))] font-semibold tracking-tight text-ink">
            Set your status
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-muted transition-colors duration-150 hover:bg-raised hover:text-ink"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-1">{fields}</div>

        {/* Footer — Clear (when a status exists) · Cancel · Save. */}
        <div className="flex items-center gap-2 border-t border-line px-5 py-4">
          {active && (
            <button
              type="button"
              onClick={clearDraft}
              className="text-[calc(13px*var(--text-scale,1))] text-faint transition-colors duration-150 hover:text-danger"
            >
              Clear
            </button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={pending || !dirty}
            onClick={save}
          >
            Save
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

const LIVE_LABEL: Record<LiveState, string> = {
  online: "Online now",
  away: "Away",
  offline: "Offline",
};

/**
 * A teammate row that reveals a fuller detail card on hover/focus — so a long
 * custom status that truncates in the row is readable in full, alongside call
 * availability and last-seen. The card is portaled and fixed-positioned from the
 * row's rect, so the sidebar's overflow never clips it; it opens to the right
 * (the sidebar hugs the screen's left edge).
 */
function TeammateRow({
  person,
  live,
  now,
}: {
  person: PresencePerson;
  live: LiveState;
  now: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  // Resolved top, clamped to keep the whole card on-screen with a margin.
  // Null until measured, so the card doesn't flash at an unclamped position.
  const [top, setTop] = useState<number | null>(null);

  const fullText = statusText(person, now);
  const emoji = statusEmoji(person, now);
  const remaining = remainingLabel(person.status_until, now);
  const lastSeen =
    live === "online"
      ? "Active now"
      : person.last_seen_at
        ? `Last seen ${formatRelative(person.last_seen_at, new Date(now))}`
        : "Never signed in";

  const open = () => {
    if (ref.current) {
      setTop(ref.current.getBoundingClientRect().top); // seed near the row
      setRect(ref.current.getBoundingClientRect());
    }
  };
  const close = () => setRect(null);

  // Once the card has rendered we know its real height — clamp its top so it
  // never runs off the top or bottom edge, keeping an 8px margin either side.
  // Prefer aligning to the row; only shift up when the row sits too low.
  useLayoutEffect(() => {
    if (!rect || !cardRef.current) return;
    const MARGIN = 8;
    const h = cardRef.current.offsetHeight;
    const maxTop = window.innerHeight - h - MARGIN;
    setTop(Math.max(MARGIN, Math.min(rect.top, maxTop)));
  }, [rect]);

  return (
    <div
      ref={ref}
      onMouseEnter={open}
      onMouseLeave={close}
      onFocus={open}
      onBlur={close}
      tabIndex={0}
      className="rounded-md outline-none focus-visible:bg-raised"
    >
      {/* The row IS the chat link — "click their name to message them". The
          hover card stays a read-only tooltip; putting the link inside a
          portaled card across an 8px hover gap would make it a dexterity test. */}
      <Link
        href={`/messages/${person.id}`}
        className="block"
        aria-label={`Message ${person.name}`}
      >
        <PresenceRow person={person} live={live} now={now} />
        <LinkPending />
      </Link>

      {rect &&
        createPortal(
          <div
            ref={cardRef}
            role="tooltip"
            style={{
              position: "fixed",
              top: top ?? rect.top,
              left: rect.right + 8,
              zIndex: 60,
            }}
            className="w-60 animate-pop-in rounded-lg border border-line-strong bg-raised/95 p-3 shadow-2xl backdrop-blur-md"
          >
            <div className="flex items-center gap-2">
              <span
                style={{ color: person.color }}
                className="relative flex size-9 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface text-xs font-semibold"
              >
                {initials(person.name)}
                <span
                  className={cn(
                    "absolute -right-0.5 -top-0.5 size-2.5 rounded-full border-2 border-raised",
                    DOT[live]
                  )}
                />
              </span>
              <div className="min-w-0">
                <p
                  style={{ color: person.color }}
                  className="truncate text-[calc(13px*var(--text-scale,1))] font-semibold"
                >
                  {person.name}
                </p>
                <p className="text-[calc(11px*var(--text-scale,1))] text-faint">{LIVE_LABEL[live]}</p>
              </div>
            </div>

            {fullText && (
              <p className="mt-2.5 flex gap-1.5 text-[calc(13px*var(--text-scale,1))] leading-snug text-ink">
                {emoji && (
                  <span className="shrink-0" aria-hidden>
                    {emoji}
                  </span>
                )}
                {/* Full status — wraps, never truncated. */}
                <span className="min-w-0 wrap-break-word">{fullText}</span>
              </p>
            )}

            <div className="mt-2.5 space-y-1 border-t border-line pt-2 text-[calc(11px*var(--text-scale,1))] text-muted">
              {remaining && (
                <p className="flex items-center justify-between">
                  <span>Clears in</span>
                  <span className="font-mono text-faint">{remaining}</span>
                </p>
              )}
              <p className="flex items-center justify-between">
                <span>Call</span>
                <span
                  className={cn(
                    "flex items-center gap-1",
                    person.available_to_call ? "text-primary-dim" : "text-faint"
                  )}
                >
                  <Phone className="size-3" aria-hidden />
                  {person.available_to_call ? "Available" : "Not now"}
                </span>
              </p>
              <p className="flex items-center justify-between">
                <span>Presence</span>
                <span className="text-faint">{lastSeen}</span>
              </p>
              <p className="flex items-center justify-between">
                <span>Message</span>
                <span className="flex items-center gap-1 text-faint">
                  <MessageCircle className="size-3" aria-hidden />
                  {/* The panel also shows on a tablet, where nobody clicks. */}
                  <span className="touch:hidden">Click the row</span>
                  <span className="hidden touch:inline">Tap the row</span>
                </span>
              </p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

/**
 * Always-open team presence panel for the sidebar. Three honest signals per
 * person: a LIVE online/away dot (presence channels), a manual status (emoji +
 * label), and available-to-call. My status opens a modal editor; teammates are
 * read-only with a hover card for detail, sorted online-first then callable.
 */
/**
 * Whether the sidebar's Team list is folded away — per device, like the other
 * sidebar prefs that describe one screen rather than one person.
 *
 * Read through useSyncExternalStore with a "folded" server snapshot (folded is the default): the server
 * can't see localStorage, so it renders the list folded, and React re-renders with
 * the stored value right after hydration, before paint, rather than via a
 * setState-in-effect, which flashes and which this repo's lint rule forbids.
 */
const TEAM_OPEN_KEY = "kagu:sidebar-team-open";
const teamOpenListeners = new Set<() => void>();

function subscribeTeamOpen(listener: () => void) {
  teamOpenListeners.add(listener);
  return () => teamOpenListeners.delete(listener);
}

function readTeamOpen() {
  try {
    return localStorage.getItem(TEAM_OPEN_KEY) === "1";
  } catch {
    return false;
  }
}

function writeTeamOpen(open: boolean) {
  try {
    localStorage.setItem(TEAM_OPEN_KEY, open ? "1" : "0");
  } catch {
    // Private mode / storage full: the toggle still works for this page view.
  }
  teamOpenListeners.forEach((l) => l());
}

function useTeamOpen() {
  return useSyncExternalStore(subscribeTeamOpen, readTeamOpen, () => false);
}

/** The "TEAM" header as a disclosure button: the label, a count, a chevron. */
function TeamToggle({
  open,
  meta,
  controls,
}: {
  open: boolean;
  meta?: string;
  controls: string;
}) {
  return (
    <button
      type="button"
      onClick={() => writeTeamOpen(!open)}
      aria-expanded={open}
      aria-controls={controls}
      className="chrome group flex w-full items-center gap-1.5 rounded-md px-2 pb-1 pt-1 text-left transition-colors duration-150 hover:bg-raised/60"
    >
      <ChevronRight
        className={cn(
          "size-3 shrink-0 text-faint transition-transform duration-200 ease-mac motion-reduce:transition-none",
          open && "rotate-90"
        )}
        aria-hidden
      />
      <span className="text-[calc(11px*var(--text-scale,1))] font-medium uppercase tracking-wide text-faint group-hover:text-muted">
        Team
      </span>
      {meta && (
        <span className="ml-auto font-mono text-[calc(10px*var(--text-scale,1))] tabular-nums text-faint">
          {meta}
        </span>
      )}
    </button>
  );
}

/**
 * Folds its children with a grid-rows 0fr↔1fr transition: animates to the
 * content's real height without measuring it, and the rows below slide rather
 * than jump. `inert` when closed, so hidden rows can't be tabbed into.
 */
function TeamFold({ id, open, children }: { id: string; open: boolean; children: React.ReactNode }) {
  return (
    <div
      id={id}
      inert={!open}
      className={cn(
        "grid transition-[grid-template-rows] duration-300 ease-mac motion-reduce:transition-none",
        open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      )}
    >
      <div className="min-h-0 space-y-0.5 overflow-hidden">{children}</div>
    </div>
  );
}

export function SidebarPresence({
  people,
  meId,
  collapsed,
  onExpand,
  canStatus,
}: {
  people: PresencePerson[];
  meId: string;
  /** Icon-only rail: the panel becomes a stack of dots that expands on click. */
  collapsed?: boolean;
  onExpand?: () => void;
  /**
   * Status-section access (0052). Without it this degrades to a plain roster:
   * no live dots, no statuses, no editor — just who's on the team. The data is
   * already blanked server-side in getPresence; this hides the affordances that
   * would otherwise read as "everyone is offline".
   */
  canStatus?: boolean;
}) {
  const { pending, run } = useAction();
  const live = useLivePresence(meId);

  // A ticking "now" so countdowns update and expired statuses fall away on their
  // own, without waiting for an unrelated refresh. Coarse (30s) — presence timing
  // needn't be to-the-second, and it keeps re-renders cheap.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(t);
  }, []);

  const [editing, setEditing] = useState(false);
  const [session, setSession] = useState(0);
  const teamOpen = useTeamOpen();
  const foldId = useId();

  const me = people.find((p) => p.id === meId);

  function stateOf(id: string): LiveState {
    return live[id] ?? "offline";
  }

  function setStatus(fields: {
    kind: StatusKind;
    emoji?: string | null;
    text?: string | null;
    call: boolean;
    durationMs: number;
  }) {
    run(() =>
      updateMyStatus({
        kind: fields.kind,
        emoji: fields.emoji,
        text: fields.text,
        availableToCall: fields.call,
        durationMs: fields.durationMs,
      })
    );
  }

  const onlineCount = people.filter((p) => stateOf(p.id) === "online").length;

  const others = [...people]
    .filter((p) => p.id !== meId)
    .sort(
      (a, b) =>
        Number(stateOf(b.id) === "online") - Number(stateOf(a.id) === "online") ||
        Number(b.available_to_call) - Number(a.available_to_call) ||
        a.name.localeCompare(b.name)
    );

  // No Status access: a roster, and nothing that pretends to be presence. The
  // alternative — reusing the full panel against blanked data — would render
  // "0/7 online" and a column of grey dots, which reads as an outage rather
  // than as a permission you don't have.
  if (canStatus === false) {
    const roster = [...(me ? [me] : []), ...others];
    if (collapsed) {
      return (
        <div className="border-t border-line px-2 py-2">
          <button
            type="button"
            onClick={onExpand}
            title={`Team: ${people.length} ${people.length === 1 ? "person" : "people"}`}
            aria-label={`Team: ${people.length} people. Expand the sidebar.`}
            className="flex w-full flex-col items-center gap-1.5 rounded-md py-1 transition-colors duration-150 hover:bg-raised/60"
          >
            {roster.slice(0, 5).map((p) => (
              <span
                key={p.id}
                style={{ backgroundColor: p.color }}
                className="grid size-6 place-items-center rounded-full text-[calc(10px*var(--text-scale,1))] font-semibold text-bg"
                aria-hidden
              >
                {p.name.slice(0, 1).toUpperCase()}
              </span>
            ))}
          </button>
        </div>
      );
    }
    return (
      <div className="space-y-0.5 border-t border-line px-2 py-2">
        <TeamToggle open={teamOpen} meta={String(roster.length)} controls={foldId} />
        <TeamFold id={foldId} open={teamOpen}>
        {roster.map((p) => (
          <div
            key={p.id}
            className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5"
          >
            <span
              style={{ backgroundColor: p.color }}
              className="grid size-6 shrink-0 place-items-center rounded-full text-[calc(10px*var(--text-scale,1))] font-semibold text-bg"
              aria-hidden
            >
              {p.name.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1 truncate text-[calc(13px*var(--text-scale,1))] text-muted">
              {p.id === meId ? "You" : p.name}
            </span>
          </div>
        ))}
        </TeamFold>
      </div>
    );
  }

  // Collapsed rail: there is no room for names, status text or a hover card, so
  // the panel degrades to the one signal that still reads at 3.5rem — who is
  // here. Clicking anywhere on it widens the rail rather than opening a second
  // kind of popover, so there's exactly one way to get to the full panel.
  if (collapsed) {
    const stack = [
      ...(me ? [me] : []),
      ...others.filter((p) => stateOf(p.id) === "online"),
      ...others.filter((p) => stateOf(p.id) !== "online"),
    ].slice(0, 5);
    const hidden = people.length - stack.length;
    return (
      <div className="border-t border-line px-2 py-2">
        <button
          type="button"
          onClick={onExpand}
          title={`${onlineCount} of ${people.length} online. Expand for status.`}
          aria-label={`Team: ${onlineCount} of ${people.length} online. Expand the sidebar for status.`}
          className="flex w-full flex-col items-center gap-1.5 rounded-md py-1 transition-colors duration-150 hover:bg-raised/60"
        >
          {stack.map((p) => (
            <span key={p.id} className="relative" aria-hidden>
              <span
                style={{ backgroundColor: p.color }}
                className="grid size-6 place-items-center rounded-full text-[calc(10px*var(--text-scale,1))] font-semibold text-bg"
              >
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              {stateOf(p.id) === "online" && (
                <span className="absolute -bottom-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-surface" />
              )}
            </span>
          ))}
          {hidden > 0 && (
            <span className="font-mono text-[calc(10px*var(--text-scale,1))] text-faint" aria-hidden>
              +{hidden}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-0.5 border-t border-line px-2 py-2">
      <TeamToggle
        open={teamOpen}
        meta={`${onlineCount}/${people.length} online`}
        controls={foldId}
      />

      {/* The status editor sits OUTSIDE the fold: it's a portaled modal/sheet,
          and folding the list mid-edit must not unmount it. */}
      {me && (
        <StatusModal
          key={session}
          open={editing}
          me={me}
          now={now}
          pending={pending}
          onSet={setStatus}
          onClose={() => setEditing(false)}
        />
      )}

      <TeamFold id={foldId} open={teamOpen}>
      {me && (
        <>
          <PresenceRow
            person={me}
            live={stateOf(me.id)}
            now={now}
            label="You"
            active={editing}
            onClick={() => {
              if (editing) {
                setEditing(false);
                return;
              }
              setSession((s) => s + 1);
              setEditing(true);
            }}
          />
        </>
      )}

      {others.map((p) => (
        <TeammateRow key={p.id} person={p} live={stateOf(p.id)} now={now} />
      ))}
      </TeamFold>
    </div>
  );
}

/**
 * The whole team's status, as a sheet — for mobile.
 *
 * The desktop panel shows this inline with hover cards, which don't exist on
 * touch, so on a phone there was no way to see who's around or what anyone is
 * doing. Rows are expanded rather than hover-revealed: everything (status text,
 * remaining time, call availability, last seen) is on the row itself, and a
 * long status wraps to two lines instead of being cut off.
 *
 * Built on Sheet (ui/sheet.tsx): grabber with real swipe-to-dismiss, backdrop
 * tap, Escape, the shared scroll lock and focus trap. A teammate's whole row
 * opens your chat with them.
 *
 * `open` is optional so `{show && <TeamSheet … />}` keeps working; pass it
 * (and keep the sheet mounted) to get the slide-out on dismissal as well.
 */
export function TeamSheet({
  people,
  meId,
  onClose,
  open = true,
}: {
  people: PresencePerson[];
  meId: string;
  onClose: () => void;
  open?: boolean;
}) {
  const live = useLivePresence(meId);
  const [now] = useState(() => Date.now());
  // A row closes the sheet as it navigates. The sheet stays mounted (closed)
  // while the chat loads, so it owns the pending push for the progress bar.
  const push = usePendingPush();

  const stateOf = (id: string): LiveState => live[id] ?? "offline";
  const sorted = [...people].sort(
    (a, b) =>
      Number(stateOf(b.id) === "online") - Number(stateOf(a.id) === "online") ||
      Number(b.available_to_call) - Number(a.available_to_call) ||
      (a.id === meId ? -1 : b.id === meId ? 1 : a.name.localeCompare(b.name))
  );
  const onlineCount = people.filter((p) => stateOf(p.id) === "online").length;

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-baseline justify-between gap-3">
          <span>Team</span>
          <span className="font-mono text-[calc(12px*var(--text-scale,1))] font-normal tracking-normal text-faint">
            {onlineCount}/{people.length} online
          </span>
        </span>
      }
      flush
      footer={
        <button
          type="button"
          onClick={onClose}
          className={buttonClasses("outline", "md", "w-full text-base")}
        >
          Done
        </button>
      }
    >
      <ul className="divide-y divide-line border-y border-line">
        {sorted.map((p) => {
          const state = stateOf(p.id);
          const text = statusText(p, now);
          const emoji = statusEmoji(p, now);
          const remaining = remainingLabel(p.status_until, now);
          const mine = p.id === meId;
          const body = (
            <>
              <span className="relative mt-0.5 shrink-0" aria-hidden>
                <span
                  style={{ backgroundColor: p.color }}
                  className="grid size-9 place-items-center rounded-full text-[calc(11px*var(--text-scale,1))] font-semibold text-bg"
                >
                  {initials(p.name)}
                </span>
                <span
                  className={cn(
                    "absolute -bottom-0.5 -right-0.5 size-3 rounded-full border-2 border-raised",
                    state === "online"
                      ? "bg-primary"
                      : state === "away"
                        ? "bg-amber"
                        : "bg-line-strong"
                  )}
                />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-[calc(15px*var(--text-scale,1))] font-medium text-ink">
                    {mine ? "You" : p.name}
                  </span>
                  {p.available_to_call && (
                    <Phone className="size-3.5 shrink-0 text-primary-dim" aria-label="Available to call" />
                  )}
                </span>
                <span className="mt-0.5 line-clamp-2 text-[calc(13px*var(--text-scale,1))] text-muted">
                  {emoji && <span className="me-1">{emoji}</span>}
                  {text ?? (state === "online" ? "Online" : "No status")}
                  {remaining && <span className="text-faint"> · {remaining}</span>}
                </span>
              </span>
              {!mine && (
                <span className="grid size-9 shrink-0 place-items-center self-center text-muted">
                  <MessageCircle className="size-4.5" aria-hidden />
                  <span className="sr-only">Message</span>
                </span>
              )}
            </>
          );
          const row = "flex min-h-14 w-full items-start gap-3 px-4 py-3 text-start";
          return (
            <li key={p.id}>
              {mine ? (
                <div className={row}>{body}</div>
              ) : (
                <Link
                  href={`/messages/${p.id}`}
                  onClick={(event) => {
                    if (isPlainClick(event)) {
                      event.preventDefault();
                      push(`/messages/${p.id}`);
                    }
                    onClose();
                  }}
                  className={cn(row, "chrome pressable transition-colors duration-150 hover:bg-surface active:bg-surface")}
                >
                  {body}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

/**
 * Set-your-status, for the mobile top bar.
 *
 * The whole presence panel lives inside the desktop `<aside>`, which is
 * `hidden md:flex` — so on a phone there was NO way to change your own status
 * at all (reported by Sait, 2026-07-19). Rather than duplicate the editor, this
 * is just a trigger that opens the same `StatusModal` (a bottom sheet on
 * touch); teammates' presence is in TeamSheet on the More page.
 *
 * The button is 44px with a 20px glyph on touch, matching the nav bar's other
 * controls; 32px on desktop.
 */
export function StatusButton({
  people,
  meId,
}: {
  people: PresencePerson[];
  meId: string;
}) {
  const { pending, run } = useAction();
  const [editing, setEditing] = useState(false);
  // A fresh key per open: the editor stays mounted so its sheet can slide
  // out, and the key is what resets the draft to the saved status next time.
  const [session, setSession] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(t);
  }, []);

  const me = people.find((p) => p.id === meId);
  if (!me) return null;

  const emoji = statusEmoji(me, now);

  return (
    <>
      <button
        type="button"
        onClick={() => {
          // Only a real open starts a new draft. The More page's status row
          // forwards stray clicks to this button, and a second "open" while
          // editing must not throw the draft away.
          if (editing) return;
          setSession((s) => s + 1);
          setEditing(true);
        }}
        aria-label="Set your status"
        aria-haspopup="dialog"
        title="Set your status"
        className="chrome pressable flex size-8 items-center justify-center rounded-md text-muted transition-colors duration-150 hover:bg-raised hover:text-ink touch:size-11 touch:rounded-full touch:text-ink"
      >
        {emoji ? (
          <span className="text-base leading-none touch:text-xl" aria-hidden>
            {emoji}
          </span>
        ) : (
          <Smile className="size-4 touch:size-5" aria-hidden />
        )}
      </button>
      <StatusModal
        key={session}
        open={editing}
        me={me}
        now={now}
        pending={pending}
        onSet={(fields) =>
          run(() =>
            updateMyStatus({
              kind: fields.kind,
              emoji: fields.emoji,
              text: fields.text,
              availableToCall: fields.call,
              durationMs: fields.durationMs,
            })
          )
        }
        onClose={() => setEditing(false)}
      />
    </>
  );
}

/**
 * The team strip pinned to the top of every screen: who's here and what they're
 * up to, without opening anything. Rendered twice by the shell — inside the
 * phone nav bar (under its title row) and as a sticky bar over the desktop
 * content column — and each copy hides itself at the other breakpoint.
 *
 * One chip per person: avatar with the live dot and the status emoji, first
 * name, and a one-line status (or the presence fallback). You come first and
 * open the status editor; teammates follow online-first and open your chat
 * with them. The count at the leading edge opens the full TeamSheet.
 *
 * Its height (44px) is `--teambar-h` in the (app) layout's shell CSS, keyed
 * off `[data-team-bar]`, so content pads for it from the first paint.
 */
export function TeamBar({
  people,
  meId,
  className,
}: {
  people: PresencePerson[];
  meId: string;
  className?: string;
}) {
  const { pending, run } = useAction();
  const live = useLivePresence(meId);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(t);
  }, []);

  const [editing, setEditing] = useState(false);
  const [session, setSession] = useState(0);
  const [teamOpen, setTeamOpen] = useState(false);

  const stateOf = (id: string): LiveState => live[id] ?? "offline";
  const rank = (id: string) => ({ online: 0, away: 1, offline: 2 })[stateOf(id)];

  const me = people.find((p) => p.id === meId);
  const others = people
    .filter((p) => p.id !== meId)
    .sort(
      (a, b) =>
        rank(a.id) - rank(b.id) ||
        Number(b.available_to_call) - Number(a.available_to_call) ||
        a.name.localeCompare(b.name)
    );
  const onlineCount = people.filter((p) => stateOf(p.id) === "online").length;

  const chip =
    "chrome pressable flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-start transition-colors duration-150 hover:bg-raised focus-visible:bg-raised focus-visible:outline-none";

  return (
    <div data-team-bar className={cn("flex h-11 items-center gap-1", className)}>
      <button
        type="button"
        onClick={() => setTeamOpen(true)}
        aria-label={`Team: ${onlineCount} of ${people.length} online. Show everyone.`}
        title="Show the whole team"
        className="chrome pressable flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-mono text-[calc(11px*var(--text-scale,1))] text-faint transition-colors duration-150 hover:bg-raised hover:text-ink"
      >
        <span className={cn("size-2 rounded-full", onlineCount > 0 ? DOT.online : DOT.offline)} aria-hidden />
        {onlineCount}/{people.length}
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {me && (
          <button
            type="button"
            onClick={() => {
              if (editing) return;
              setSession((s) => s + 1);
              setEditing(true);
            }}
            aria-label="Set your status"
            aria-haspopup="dialog"
            className={cn(chip, editing && "bg-raised")}
          >
            <TeamChip person={me} live={stateOf(me.id)} now={now} label="You" />
          </button>
        )}
        {others.map((p) => (
          <Link
            key={p.id}
            href={`/messages/${p.id}`}
            aria-label={`Message ${p.name}`}
            title={[p.name, LIVE_LABEL[stateOf(p.id)], statusText(p, now)].filter(Boolean).join(" · ")}
            className={chip}
          >
            <TeamChip person={p} live={stateOf(p.id)} now={now} />
          </Link>
        ))}
      </div>
      {me && (
        <StatusModal
          key={session}
          open={editing}
          me={me}
          now={now}
          pending={pending}
          onSet={(fields) =>
            run(() =>
              updateMyStatus({
                kind: fields.kind,
                emoji: fields.emoji,
                text: fields.text,
                availableToCall: fields.call,
                durationMs: fields.durationMs,
              })
            )
          }
          onClose={() => setEditing(false)}
        />
      )}
      <TeamSheet open={teamOpen} people={people} meId={meId} onClose={() => setTeamOpen(false)} />
    </div>
  );
}

/** One person in the TeamBar: avatar (live dot + status emoji), name, status line. */
function TeamChip({
  person,
  live,
  now,
  label,
}: {
  person: PresencePerson;
  live: LiveState;
  now: number;
  label?: string;
}) {
  const emoji = statusEmoji(person, now);
  const sub =
    statusText(person, now) ??
    (live === "online"
      ? "Online"
      : live === "away"
        ? "Away"
        : person.last_seen_at
          ? formatRelative(person.last_seen_at, new Date(now))
          : "Offline");

  return (
    <>
      <span className={cn("relative shrink-0", live === "offline" && "opacity-60")} aria-hidden>
        <span
          style={{ backgroundColor: person.color }}
          className="grid size-7 place-items-center rounded-full text-[calc(10px*var(--text-scale,1))] font-semibold text-bg"
        >
          {initials(person.name)}
        </span>
        <span
          className={cn(
            "absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-surface",
            DOT[live]
          )}
        />
        {emoji && (
          <span className="absolute -left-1 -top-1 grid size-4 place-items-center rounded-full border border-line bg-surface text-[calc(9px*var(--text-scale,1))] leading-none">
            {emoji}
          </span>
        )}
      </span>
      <span className="min-w-0 max-w-28 leading-tight">
        <span
          className={cn(
            "block truncate text-[calc(12px*var(--text-scale,1))] font-medium",
            live === "offline" ? "text-muted" : "text-ink"
          )}
        >
          {label ?? person.name.split(" ")[0]}
        </span>
        <span className="block truncate text-[calc(11px*var(--text-scale,1))] text-faint">{sub}</span>
      </span>
    </>
  );
}
