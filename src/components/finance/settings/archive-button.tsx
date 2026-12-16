"use client";

import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import type { ActionResult } from "@/lib/actions/account";

/** Archive / restore. Optimistic by way of refresh: the row's chip flips when the server answers. */
export function ArchiveButton({
  archived,
  onToggle,
  label,
}: {
  archived: boolean;
  onToggle: (next: boolean) => Promise<ActionResult>;
  label: string;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`${archived ? "Restore" : "Archive"} ${label}`}
      onClick={() => run(() => onToggle(!archived), { onSuccess: () => router.refresh(), success: archived ? "Restored." : "Archived." })}
    >
      {archived ? <ArchiveRestore className="size-3.5" aria-hidden /> : <Archive className="size-3.5" aria-hidden />}
      {archived ? "Restore" : "Archive"}
    </Button>
  );
}
