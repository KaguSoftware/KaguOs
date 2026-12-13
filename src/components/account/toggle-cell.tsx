"use client";

import { useId } from "react";
import { Checkbox } from "@/components/ui/checkbox";

/**
 * A settings row whose whole job is one on/off choice: the title (and an
 * optional note under it) on the start side, the app's own Checkbox on the end
 * side, inside a ListGroup. The whole row is the <label>, so a tap anywhere on
 * it toggles; the note sits outside the label's text so screen readers hear
 * the title as the control's name and the note (linked by aria-describedby)
 * as its description.
 *
 * No switch control on purpose: the design system has the Checkbox and bans
 * custom controls, and a checkbox at the row's end reads as a setting.
 */
export function ToggleCell({
  title,
  note,
  checked,
  onChange,
  disabled,
}: {
  title: React.ReactNode;
  note?: React.ReactNode;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  const noteId = useId();
  return (
    <div className="px-4 py-2">
      <Checkbox
        checked={checked}
        aria-describedby={note != null ? noteId : undefined}
        disabled={disabled}
        onChange={(e) => onChange(e.currentTarget.checked)}
        label={title}
        className="flex w-full flex-row-reverse justify-between gap-3 text-[calc(16px*var(--text-scale,1))] text-ink"
      />
      {note != null && (
        <p id={noteId} className="-mt-1 pb-1 pe-10 text-[calc(13px*var(--text-scale,1))] text-muted">
          {note}
        </p>
      )}
    </div>
  );
}
