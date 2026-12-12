"use client";

import { useState } from "react";
import { ArrowRight, Check } from "lucide-react";
import { haptic } from "@/lib/native-bridge";
import { MEMBER_COLORS, isHexColor } from "@/lib/colors";
import { cn } from "@/lib/utils";

/** Swatch grid for member identity colors, plus a custom-hex field. */
export function ColorPicker({
  value,
  onChange,
  disabled,
  className,
}: {
  value: string | null;
  onChange: (key: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const customActive = !!value && isHexColor(value);
  const [hex, setHex] = useState(customActive ? value! : "");
  const trimmed = hex.trim();
  const selectedLabel = MEMBER_COLORS.find((c) => c.key === value)?.label;
  const canSubmit = isHexColor(trimmed) && !disabled;

  function submitHex() {
    if (!canSubmit) return;
    onChange(trimmed.toLowerCase());
  }

  return (
    <div className={cn("flex flex-col gap-2.5", className)}>
      <div
        role="radiogroup"
        aria-label="Pick your color"
        className="flex max-w-xs flex-wrap gap-1.5 touch:max-w-sm touch:gap-0"
      >
        {MEMBER_COLORS.map((color) => {
          const selected = value === color.key;
          return (
            <button
              key={color.key}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={color.label}
              title={color.label}
              disabled={disabled}
              onClick={() => {
                haptic("light");
                onChange(color.key);
              }}
              // The button is the 44px target on touch; the 24px dot inside is
              // what you see, so the look is unchanged.
              className="group chrome pressable flex size-6 items-center justify-center rounded-full disabled:pointer-events-none disabled:opacity-50 touch:size-11"
            >
              <span
                style={{ backgroundColor: color.css }}
                className={cn(
                  "flex size-6 items-center justify-center rounded-full transition-transform duration-150 ease-mac",
                  "group-hover:scale-110",
                  selected && "ring-2 ring-ink ring-offset-2 ring-offset-surface"
                )}
              >
                {selected && <Check className="size-3 text-primary-ink" aria-hidden />}
              </span>
            </button>
          );
        })}
      </div>

      {/* A phone has no tooltip, so the picked color's name is shown as text. */}
      {selectedLabel && (
        <p className="hidden text-xs text-muted touch:block">{selectedLabel}</p>
      )}

      <div className="flex items-center gap-1.5">
        <span
          aria-hidden
          style={isHexColor(trimmed) ? { backgroundColor: trimmed } : undefined}
          className={cn(
            "size-6 shrink-0 rounded-full border border-line",
            isHexColor(trimmed) ? "border-transparent" : "bg-transparent",
            customActive && "ring-2 ring-ink ring-offset-2 ring-offset-surface"
          )}
        />
        <input
          value={hex}
          onChange={(e) => setHex(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              submitHex();
            }
          }}
          placeholder="#7c5cff"
          maxLength={7}
          disabled={disabled}
          aria-label="Custom hex color"
          data-no-ring
          className="w-24 rounded-md border border-line bg-surface px-2 py-1 font-mono text-xs text-ink touch:h-11 touch:w-32 touch:text-base placeholder:text-faint focus:border-line-strong focus:outline-none disabled:opacity-50"
        />
        <button
          type="button"
          onClick={submitHex}
          disabled={!canSubmit}
          aria-label="Use custom color"
          title="Use custom color"
          className="chrome pressable inline-flex size-6 items-center justify-center rounded-md border border-line-strong text-muted touch:size-11 transition-colors duration-150 hover:border-primary hover:text-primary-dim disabled:opacity-40 disabled:hover:border-line-strong disabled:hover:text-muted"
        >
          <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>
    </div>
  );
}
