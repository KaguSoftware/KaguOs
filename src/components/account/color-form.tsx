"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { updateMyColor } from "@/lib/actions/account";
import { setUserColor } from "@/lib/actions/admin";
import { ColorPicker } from "@/components/ui/color-picker";
import { ListCell } from "@/components/ui/list-cell";
import { Sheet } from "@/components/ui/sheet";
import { MEMBER_COLORS, isHexColor } from "@/lib/colors";
import { buttonClasses, cn } from "@/lib/utils";

/** "Teal", or the hex itself for a custom colour. */
export function colorName(key: string | null): string {
  if (!key) return "";
  if (isHexColor(key)) return key.toUpperCase();
  return MEMBER_COLORS.find((c) => c.key === key)?.label ?? key;
}

/**
 * The phone's Account row for your colour: the current one as a dot and its
 * name, opening a sheet with the same picker as the desktop panel. A pick
 * saves at once (as it does on desktop), so the footer says Done, not Save.
 */
export function MyColorCell({
  current,
  css,
  teamColors = [],
}: {
  current: string | null;
  /** The colour as CSS, resolved by the page (memberColorCss). */
  css: string;
  teamColors?: { id: string; name: string; css: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ListCell
        title="Color"
        trailing={
          <span className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-3 shrink-0 rounded-full"
              style={{ backgroundColor: css }}
            />
            {colorName(current)}
          </span>
        }
        chevron
        onClick={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Your color"
        flush
        footer={
          <button
            type="button"
            onClick={() => setOpen(false)}
            className={buttonClasses("primary", "md", "w-full text-base")}
          >
            Done
          </button>
        }
      >
        <MyColorForm current={current} teamColors={teamColors} />
      </Sheet>
    </>
  );
}

export function MyColorForm({
  current,
  teamColors = [],
}: {
  current: string | null;
  teamColors?: { id: string; name: string; css: string }[];
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-3 p-4">
      <ColorPicker
        value={current}
        disabled={pending}
        onChange={(key) => {
          setError(null);
          startTransition(async () => {
            const result = await updateMyColor(key);
            if (result && !result.ok) setError(result.message);
          });
        }}
      />
      <div className="flex items-center gap-2">
        {pending && <Loader2 className="size-3.5 animate-spin text-faint" aria-hidden />}
        <p className={cn("text-[calc(13px*var(--text-scale,1))]", error ? "text-danger" : "text-faint")}>
          {error ?? "Your name shows in this color everywhere: tasks you claim, comments, progress."}
        </p>
      </div>

      {teamColors.length > 0 && (
        <div className="border-t border-line pt-3">
          <p className="mb-2 text-xs text-faint">
            Taken by the team. Pick something that stands apart.
          </p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1.5">
            {teamColors.map((m) => (
              <li key={m.id} className="flex items-center gap-1.5">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: m.css }}
                  aria-hidden
                />
                <span className="text-[calc(13px*var(--text-scale,1))]" style={{ color: m.css }}>
                  {m.name}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Admin override variant — same picker, targets any user. */
export function AdminColorPicker({
  userId,
  current,
}: {
  userId: string;
  current: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-1.5">
      <ColorPicker
        value={current}
        disabled={pending}
        onChange={(key) => {
          setError(null);
          startTransition(async () => {
            const result = await setUserColor(userId, key);
            if (result && !result.ok) setError(result.message);
          });
        }}
      />
      {error && (
        <p role="status" className="text-[calc(13px*var(--text-scale,1))] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
