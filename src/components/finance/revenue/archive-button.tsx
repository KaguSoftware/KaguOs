"use client";

import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/lib/use-action";
import { setCounterpartyArchived } from "@/lib/fin/actions/counterparties";
import { setProjectArchived } from "@/lib/fin/actions/projects";

/** Archive / restore. Nothing is deleted, it only leaves the pickers and lists. */
export function ArchiveButton({
  target,
  id,
  archived,
}: {
  target: "counterparty" | "project";
  id: string;
  archived: boolean;
}) {
  const router = useRouter();
  const { pending, run } = useAction();
  const fn = target === "counterparty" ? setCounterpartyArchived : setProjectArchived;
  const Icon = archived ? ArchiveRestore : Archive;
  return (
    <Button
      type="button"
      variant="outline"
      disabled={pending}
      onClick={() =>
        run(() => fn(id, !archived), {
          success: archived ? "Restored." : "Archived.",
          onSuccess: () => router.refresh(),
        })
      }
    >
      <Icon className="size-3.5" aria-hidden />
      {archived ? "Restore" : "Archive"}
    </Button>
  );
}
