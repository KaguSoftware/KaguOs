"use client";

import { useState } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAction } from "@/lib/use-action";
import { resolveReviewFlag } from "@/lib/fin/actions/review";

export type ReviewFlagView = {
  id: string;
  kind: "reclassify_partner_ledger" | "possible_double_count" | "other";
  note: string;
  resolved_at: string | null;
  resolution_note: string | null;
};

export const FLAG_TITLE: Record<ReviewFlagView["kind"], string> = {
  reclassify_partner_ledger: "Needs reclassification → partner ledger",
  possible_double_count: "Possible double count",
  other: "Needs review",
};

/**
 * The amber "look at this" strip on a flagged record. It explains the flag and
 * lets a member mark it reviewed with a note. It never edits the record.
 */
export function ReviewFlagBanner({ flag }: { flag: ReviewFlagView }) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  const { run, pending } = useAction();

  if (flag.resolved_at) {
    return (
      <div className="flex items-start gap-2.5 rounded-lg border border-line bg-surface px-4 py-3 text-[calc(13px*var(--text-scale,1))]">
        <Flag className="mt-0.5 size-4 shrink-0 text-faint" aria-hidden />
        <p className="text-muted">
          <span className="font-medium text-ink">{FLAG_TITLE[flag.kind]}</span>: reviewed. {flag.resolution_note}
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-amber/30 bg-amber/10 px-4 py-3 text-[calc(13px*var(--text-scale,1))]">
      <div className="flex items-start gap-2.5">
        <Flag className="mt-0.5 size-4 shrink-0 text-amber" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-amber">{FLAG_TITLE[flag.kind]}</p>
          <p className="mt-0.5 text-muted">{flag.note}</p>
          {open ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Input
                aria-label="What did you decide?"
                placeholder="What did you decide? e.g. moved to Majed's partner ledger"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={1000}
                className="min-w-0 flex-1"
              />
              <Button
                size="sm"
                variant="primary"
                disabled={pending || !note.trim()}
                onClick={() => run(() => resolveReviewFlag(flag.id, note), { success: "Marked as reviewed." })}
              >
                Mark reviewed
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="mt-2.5" onClick={() => setOpen(true)}>
              Mark reviewed…
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
