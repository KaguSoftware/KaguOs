"use client";

import { BellRing } from "lucide-react";
import { useState, useTransition } from "react";
import { useToast } from "@/components/ui/toast";
import { markUrgent, unmarkUrgent, type UrgentEntity } from "@/lib/actions/assistant";
import { cn } from "@/lib/utils";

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
  const [markId, setMarkId] = useState(initial);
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
        "chrome pressable inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium disabled:opacity-60 touch:h-11 touch:px-3.5",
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
