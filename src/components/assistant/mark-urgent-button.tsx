"use client";

import { BellRing } from "lucide-react";
import { useCallback, useSyncExternalStore, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { markUrgent, unmarkUrgent, type UrgentEntity } from "@/lib/actions/assistant";
import { cn } from "@/lib/utils";

/*
 * A mark changed on this screen, shared by every control showing it. The
 * project page has two (this button in the desktop header, the phone ⋯ menu
 * in work/project-page-menu.tsx), one hidden by CSS, and a phone turned to
 * landscape shows the other: each with its own state, they would disagree.
 * Until a change, every copy shows the server's `markId`, on the server and in
 * hydration alike. A key's change is forgotten once nothing shows it (the
 * page was left), so the next visit starts from the server again.
 */
const changed = new Map<string, string | null>();
const markListeners = new Map<string, Set<() => void>>();

/** The current mark for `entity:entityId` and a setter every copy follows. */
export function useUrgentMark(entity: UrgentEntity, entityId: string, initial: string | null) {
  const key = `${entity}:${entityId}`;
  const subscribe = useCallback(
    (listener: () => void) => {
      const set = markListeners.get(key) ?? new Set<() => void>();
      set.add(listener);
      markListeners.set(key, set);
      return () => {
        set.delete(listener);
        if (set.size === 0) {
          markListeners.delete(key);
          changed.delete(key);
        }
      };
    },
    [key]
  );
  const markId = useSyncExternalStore(
    subscribe,
    () => (changed.has(key) ? (changed.get(key) ?? null) : initial),
    () => initial
  );
  const setMarkId = useCallback(
    (next: string | null) => {
      changed.set(key, next);
      for (const listener of markListeners.get(key) ?? []) listener();
    },
    [key]
  );
  return [markId, setMarkId] as const;
}

/**
 * Majed only: mark this as urgent, and any change someone else makes to it
 * (a task's state, a milestone's status…) pushes to his phone.
 */
export function MarkUrgentButton({ entity, entityId, markId: initial, className }: {
  entity: UrgentEntity;
  entityId: string;
  markId: string | null;
  className?: string;
}) {
  const [markId, setMarkId] = useUrgentMark(entity, entityId, initial);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const marked = markId !== null;

  return (
    <button
      type="button"
      disabled={pending}
      aria-pressed={marked}
      onClick={() =>
        startTransition(async () => {
          const result = marked ? await unmarkUrgent(markId) : await markUrgent(entity, entityId);
          if (!result.ok) {
            toast.error(result.message);
            return;
          }
          setMarkId(marked ? null : (result.data as string));
          toast.success(result.message);
        })
      }
      className={cn(
        "chrome pressable inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[calc(13px*var(--text-scale,1))] font-medium disabled:opacity-60 touch:h-11 touch:px-3.5",
        marked ? "border-danger/30 bg-danger/10 text-danger" : "border-line text-muted hover:bg-raised hover:text-ink",
        className,
      )}
      title={marked ? "You get a push when someone changes this" : "Push me when someone changes this"}
    >
      <BellRing className="size-3.5" aria-hidden />
      {marked ? "Urgent" : "Mark urgent"}
    </button>
  );
}
