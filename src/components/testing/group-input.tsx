"use client";

import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { Input } from "@/components/ui/input";
import { usePopoverDismiss } from "@/lib/use-popover-dismiss";
import { usePopoverSide } from "@/lib/use-popover-side";
import { cn } from "@/lib/utils";

/** Typing narrows the list, so past this many it isn't being read anyway. */
const MAX_SHOWN = 50;

/**
 * A group path: free text, with the project's existing groups suggested in
 * Dropdown's popover. Nothing is highlighted until you arrow to it, so Enter on
 * what you typed still submits the form around it.
 */
export function GroupInput({
  value,
  onChange,
  groups,
  inputRef,
  className,
  inputClassName,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "list"> & {
  value: string;
  onChange: (value: string) => void;
  groups: string[];
  inputRef?: RefObject<HTMLInputElement | null>;
  /** On the wrapper, which is what the surrounding layout sizes. */
  className?: string;
  inputClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const rootRef = useRef<HTMLDivElement>(null);
  const ownRef = useRef<HTMLInputElement>(null);
  const fieldRef = inputRef ?? ownRef;
  const listRef = useRef<HTMLUListElement>(null);
  const listboxId = useId();

  const matches = useMemo(() => {
    const q = value.trim().toLowerCase();
    return groups
      .filter((g) => g !== value && g.toLowerCase().includes(q))
      .slice(0, MAX_SHOWN);
  }, [groups, value]);
  const shown = open && matches.length > 0;
  const side = usePopoverSide(rootRef, shown);
  usePopoverDismiss(shown, rootRef, fieldRef, () => setOpen(false));

  // Scrolls the list only; scrollIntoView could move the page too.
  useEffect(() => {
    const list = listRef.current;
    const el = list?.children[active] as HTMLElement | undefined;
    if (!list || !el) return;
    if (el.offsetTop < list.scrollTop) list.scrollTop = el.offsetTop;
    else if (el.offsetTop + el.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = el.offsetTop + el.offsetHeight - list.clientHeight;
    }
  }, [active]);

  function show() {
    setActive(-1);
    setOpen(true);
  }

  function pick(group: string) {
    onChange(group);
    setOpen(false);
  }

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      <Input
        {...props}
        ref={fieldRef}
        className={inputClassName}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={shown ? listboxId : undefined}
        aria-activedescendant={
          shown && matches[active] ? `${listboxId}-${active}` : undefined
        }
        onChange={(e) => {
          onChange(e.target.value);
          show();
        }}
        onClick={show}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!shown) show();
            else setActive((i) => Math.min(matches.length - 1, i + 1));
          } else if (e.key === "ArrowUp" && shown) {
            e.preventDefault();
            setActive((i) => Math.max(-1, i - 1));
          } else if (e.key === "Enter" && shown && matches[active]) {
            e.preventDefault();
            pick(matches[active]);
          } else {
            props.onKeyDown?.(e);
          }
        }}
      />
      {shown && (
        <div
          // Keeps the field focused: a press on an option or the scrollbar would
          // otherwise blur it, which closes the list.
          onMouseDown={(e) => e.preventDefault()}
          className={cn(
            "absolute z-10 w-full animate-pop-in overflow-hidden rounded-md border border-line bg-raised/90 shadow-lg shadow-black/40 backdrop-blur-md",
            side === "top" ? "bottom-full mb-1 origin-bottom" : "top-full mt-1 origin-top"
          )}
        >
          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label="Existing groups"
            className="relative max-h-56 overflow-y-auto py-1"
          >
            {matches.map((group, index) => (
              <li
                key={group}
                id={`${listboxId}-${index}`}
                role="option"
                aria-selected={index === active}
                onMouseEnter={() => setActive(index)}
                onClick={() => pick(group)}
                className={cn(
                  "flex cursor-pointer items-center px-3 py-1.5 text-sm touch:min-h-11",
                  index === active ? "bg-surface text-ink" : "text-muted"
                )}
              >
                <span className="truncate">{group}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
