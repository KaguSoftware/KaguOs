"use client";

import { useState } from "react";
import Link from "next/link";
import { Pencil, Repeat2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ConfirmSheet, MoreButton, type SheetAction } from "@/components/ui/sheet";
import { decide, editDecision, removeAgreed } from "@/lib/actions/agreed";
import { useAction } from "@/lib/use-action";
import { cn, formatDate } from "@/lib/utils";
import type { TeamDecision } from "@/lib/agreed/types";

const T13 = "text-[calc(13px*var(--text-scale,1))]";

export function DecisionRow({
  decision,
  replacedBy,
  replaces,
  meeting,
  me,
  meetingOpen = false,
  isNew = false,
  showWhere = true,
}: {
  decision: TeamDecision;
  /** The decision that took this one's place. */
  replacedBy?: TeamDecision;
  /** The one this took the place of. */
  replaces?: TeamDecision;
  meeting?: { id: string; title: string };
  me: string;
  /** Wording can still be corrected while its meeting is open. */
  meetingOpen?: boolean;
  isNew?: boolean;
  showWhere?: boolean;
}) {
  const { run } = useAction();
  const [mode, setMode] = useState<"view" | "edit" | "replace">("view");
  const [confirming, setConfirming] = useState(false);

  const actions: SheetAction[] = [];
  if (!replacedBy) {
    if (meetingOpen) actions.push({ label: "Correct the wording", icon: <Pencil />, onSelect: () => setMode("edit") });
    actions.push({ label: "Replace with a new decision", icon: <Repeat2 />, onSelect: () => setMode("replace") });
    if (meetingOpen && decision.created_by === me)
      actions.push({
        label: "Remove",
        icon: <Trash2 />,
        destructive: true,
        onSelect: () => setConfirming(true),
      });
  }

  return (
    <li id={`d-${decision.id}`} className="scroll-mt-20 px-4 py-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p
            className={cn(
              "break-words text-[calc(15px*var(--text-scale,1))] leading-6",
              replacedBy ? "text-faint line-through" : "text-ink"
            )}
          >
            {decision.body}
          </p>
          {decision.reason && (
            <p className={cn("break-words", replacedBy ? "text-faint" : "text-muted", T13)}>
              Why: {decision.reason}
            </p>
          )}
          <p className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-faint", T13)}>
            {isNew && <Badge tone="green">New</Badge>}
            <span className="tabular-nums">{formatDate(decision.decided_on)}</span>
            {showWhere && meeting && (
              <Link
                href={`/agreed/meetings/${meeting.id}`}
                className="min-w-0 truncate underline decoration-line-strong underline-offset-2 transition-colors duration-150 hover:text-ink"
              >
                {meeting.title}
              </Link>
            )}
            {decision.poll_id && <span>By vote</span>}
          </p>
          {replacedBy && (
            <p className={cn("mt-1 text-muted", T13)}>
              Replaced {formatDate(replacedBy.decided_on)} by:{" "}
              <Link
                href={`/agreed/decisions#d-${replacedBy.id}`}
                className="text-ink underline decoration-line-strong underline-offset-2"
              >
                {replacedBy.body}
              </Link>
            </p>
          )}
          {replaces && !replacedBy && (
            <p className={cn("mt-1 text-faint", T13)}>
              Before: <span className="line-through">{replaces.body}</span>
            </p>
          )}
          {mode !== "view" && (
            <DecisionForm
              initial={mode === "edit" ? decision : undefined}
              submitLabel={mode === "edit" ? "Save" : "Replace it"}
              onClose={() => setMode("view")}
              onSubmit={(body, reason) =>
                mode === "edit"
                  ? editDecision(decision.id, body, reason)
                  : decide({
                      body,
                      reason,
                      replacesId: decision.id,
                      meetingId: meetingOpen ? decision.meeting_id : null,
                    })
              }
            />
          )}
        </div>
        {actions.length > 0 && mode === "view" && (
          <MoreButton label={`Actions for ${decision.body}`} title={decision.body} actions={actions} className="-my-1 touch:-my-2.5" />
        )}
      </div>
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Remove this decision?"
        message="Only for something added by mistake. If you changed your minds, replace it instead."
        confirmLabel="Remove"
        destructive
        onConfirm={() => run(() => removeAgreed("decision", decision.id), { success: "Removed." })}
      />
    </li>
  );
}

export function DecisionForm({
  initial,
  submitLabel,
  onSubmit,
  onClose,
}: {
  initial?: { body: string; reason: string | null };
  submitLabel: string;
  onSubmit: (body: string, reason: string) => Promise<{ ok: boolean; message: string } | null>;
  onClose: () => void;
}) {
  const { run, pending } = useAction();
  const [body, setBody] = useState(initial?.body ?? "");
  const [reason, setReason] = useState(initial?.reason ?? "");
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => onSubmit(body, reason) as ReturnType<typeof editDecision>, { onSuccess: onClose });
      }}
    >
      <Input
        value={body}
        onChange={(e) => setBody(e.target.value)}
        maxLength={1000}
        placeholder="What was decided"
        aria-label="What was decided"
      />
      <Input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={300}
        placeholder="Why, in one line (optional)"
        aria-label="Why"
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={pending || !body.trim()}>
          {submitLabel}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
