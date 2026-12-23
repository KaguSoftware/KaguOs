"use client";

import { useState, useTransition } from "react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { approveDraft, cancelDraft, editDraft } from "@/lib/actions/assistant";
import type { Draft, DraftStatus } from "@/lib/assistant/brain-api";
import { cn } from "@/lib/utils";

const STATUS: Record<DraftStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: "Waiting for you", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  executed: { label: "Done", tone: "green" },
  failed: { label: "Failed", tone: "danger" },
  cancelled: { label: "Cancelled", tone: "faint" },
  expired: { label: "Expired", tone: "faint" },
};

const SOURCE_LABELS: Record<string, string> = {
  web: "a web page",
  gmail: "an email",
  mail: "an email",
  whatsapp: "a WhatsApp message",
  teams: "a Teams message",
  github: "a GitHub issue",
  kaguos: "a Kagu OS message",
};

function sourceLabel(source: string): string {
  const key = source.split(/[_:]/)[0]?.toLowerCase() ?? source;
  return SOURCE_LABELS[key] ?? source;
}

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });

/**
 * What was decided or edited on this page, by draft id. The chat keeps the draft as it was first written, so when
 * its screen is drawn again an approved card must not come back with its Approve button.
 */
const changed = new Map<string, Draft>();

function current(draft: Draft, inChat: boolean): Draft {
  const seen = draft.status === "pending" ? changed.get(draft.id) : undefined;
  // A decision is final. An edit counts only in the chat: the Approvals tab has just been given the newest version.
  return seen && (seen.status !== "pending" || inChat) ? seen : draft;
}

/**
 * One draft waiting for Majed: what will happen, word for word, with Approve,
 * Edit and Cancel. Approving sends the payload hash that is on screen, so the
 * brain runs exactly what was shown, or refuses with "stale".
 */
export function DraftCard({ draft: given, canDecide, compact }: { draft: Draft; canDecide: boolean; compact?: boolean }) {
  const [initial] = useState(() => current(given, compact ?? false));
  const [draft, setDraft] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [payloadText, setPayloadText] = useState(() => JSON.stringify(initial.payload, null, 2));
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  const status = STATUS[draft.status];
  const isPending = draft.status === "pending";
  // Read once: the brain refuses an expired draft anyway, this only hides the buttons.
  const [openedAt] = useState(() => Date.now());
  const expired = isPending && new Date(draft.expiresAt).getTime() < openedAt;

  function run(fn: () => ReturnType<typeof approveDraft>, after?: () => void) {
    startTransition(async () => {
      try {
        const result = await fn();
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        changed.set(result.data.id, result.data);
        setDraft(result.data);
        setPayloadText(JSON.stringify(result.data.payload, null, 2));
        toast.success(result.message);
        after?.();
      } catch {
        toast.error("Something went wrong. Please try again.");
      }
    });
  }

  return (
    <article
      className={cn("min-w-0 rounded-lg border border-line bg-surface", compact ? "p-3" : "p-4")}
      aria-label={`Draft: ${draft.preview.title}`}
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[calc(15px*var(--text-scale,1))] font-semibold text-ink [overflow-wrap:anywhere]">{draft.preview.title}</h3>
          <p className="mt-0.5 text-xs text-faint">
            {draft.tool} · by {draft.createdBy.model === "claude" ? "Claude" : "Qwen"} · {time(draft.createdAt)}
          </p>
        </div>
        <Badge tone={expired ? "faint" : status.tone}>{expired ? "Expired" : status.label}</Badge>
      </header>

      {draft.taintedBy.length > 0 && (
        <p className="mt-3 rounded-md border border-amber/25 bg-amber/10 px-3 py-2 text-[calc(13px*var(--text-scale,1))] text-amber" role="note">
          Written after reading {[...new Set(draft.taintedBy.map(sourceLabel))].join(", ")}. Outside text can try to steer
          the assistant, so read this closely.
        </p>
      )}

      {editing ? (
        <div className="mt-3">
          <label htmlFor={`payload-${draft.id}`} className="text-xs text-muted">
            What will run (JSON)
          </label>
          <textarea
            id={`payload-${draft.id}`}
            value={payloadText}
            onChange={(e) => setPayloadText(e.target.value)}
            rows={Math.min(16, payloadText.split("\n").length + 1)}
            spellCheck={false}
            className="mt-1 w-full rounded-md border border-line bg-raised p-2 font-mono text-[calc(13px*var(--text-scale,1))] text-ink touch:text-base focus:border-primary-dim focus:outline-none"
          />
        </div>
      ) : (
        <>
          {draft.preview.body && (
            <p className="mt-3 text-[calc(15px*var(--text-scale,1))] whitespace-pre-wrap text-ink [overflow-wrap:anywhere]">{draft.preview.body}</p>
          )}
          {draft.preview.fields && draft.preview.fields.length > 0 && (
            <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[calc(13px*var(--text-scale,1))]">
              {draft.preview.fields.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-muted">{f.label}</dt>
                  <dd className="text-ink [overflow-wrap:anywhere]">{f.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}

      {draft.status === "failed" && draft.error && <p className="mt-3 text-[calc(13px*var(--text-scale,1))] text-danger">{draft.error}</p>}
      {draft.status === "cancelled" && draft.cancelReason && (
        <p className="mt-3 text-[calc(13px*var(--text-scale,1))] text-faint">Reason: {draft.cancelReason}</p>
      )}

      {isPending && !expired && canDecide && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {editing ? (
            <>
              <Button
                variant="primary"
                size="sm"
                disabled={pending}
                onClick={() => run(() => editDraft(draft.id, payloadText), () => setEditing(false))}
              >
                Save edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => {
                  setPayloadText(JSON.stringify(draft.payload, null, 2));
                  setEditing(false);
                }}
              >
                Discard
              </Button>
            </>
          ) : cancelling ? (
            <>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why? (optional)"
                maxLength={500}
                aria-label="Why cancel"
                enterKeyHint="done"
                className="h-8 min-w-0 flex-1 rounded-md border border-line bg-raised px-2 text-[calc(13px*var(--text-scale,1))] text-ink focus:border-primary-dim focus:outline-none touch:h-11 touch:basis-full touch:text-base"
              />
              <Button variant="danger" size="sm" disabled={pending} onClick={() => run(() => cancelDraft(draft.id, reason))}>
                Cancel draft
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => setCancelling(false)}>
                Keep
              </Button>
            </>
          ) : (
            <>
              <Button variant="primary" size="sm" disabled={pending} onClick={() => run(() => approveDraft(draft.id, draft.payloadHash))}>
                {pending ? "Working…" : "Approve"}
              </Button>
              <Button variant="outline" size="sm" disabled={pending} onClick={() => setEditing(true)}>
                Edit
              </Button>
              <Button variant="ghost" size="sm" disabled={pending} onClick={() => setCancelling(true)}>
                Cancel
              </Button>
              <span className="ms-auto text-xs text-faint">Expires {time(draft.expiresAt)}</span>
            </>
          )}
        </div>
      )}
      {isPending && !expired && !canDecide && <p className="mt-3 text-xs text-faint">Waiting for Majed&rsquo;s approval.</p>}
    </article>
  );
}
