"use client";

import { useState, useTransition } from "react";
import { Copy, Flag, Reply } from "lucide-react";
import { reportMessage } from "@/lib/actions/messages";
import { haptic } from "@/lib/native-bridge";
import { useToast } from "@/components/ui/toast";
import { Textarea } from "@/components/ui/input";
import { ActionMenu, menuItemClass } from "@/components/messages/action-menu";
import { MAX_REPORT_REASON } from "@/components/messages/moderation";
import { buttonClasses } from "@/lib/utils";

/**
 * The per-bubble "⋯" menu: Reply, Copy text, Report.
 *
 * It replaced a hover-only Reply button, which a touch screen could never
 * reach. Quiet on a desktop (faint at rest, full on bubble hover or focus) and
 * always fully visible where there is no hover at all.
 */
export function MessageMenu({
  messageId,
  body,
  senderLabel,
  onReply,
  canReport,
  align,
}: {
  messageId: string;
  body: string;
  /** "your message" / "Sara" — for the trigger's accessible name. */
  senderLabel: string;
  /** Absent in a read-only or blocked thread — nowhere to send a reply. */
  onReply?: () => void;
  /** Never on your own lines, an unsent temp, or a removed message. */
  canReport: boolean;
  align: "left" | "right";
}) {
  return (
    <ActionMenu
      label={`Message actions for ${senderLabel}`}
      align={align}
      triggerClassName="mb-1 opacity-30 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 [@media(hover:none)]:p-2 [@media(hover:none)]:opacity-100"
      popoverClassName="w-auto min-w-48"
    >
      {(close) => (
        // Mounted only while open, so the report form resets on every open.
        <MenuBody
          messageId={messageId}
          body={body}
          onReply={onReply}
          canReport={canReport}
          close={close}
        />
      )}
    </ActionMenu>
  );
}

function MenuBody({
  messageId,
  body,
  onReply,
  canReport,
  close,
}: {
  messageId: string;
  body: string;
  onReply?: () => void;
  canReport: boolean;
  close: () => void;
}) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  async function copy() {
    close();
    try {
      await navigator.clipboard.writeText(body);
      haptic("light");
      toast.success("Copied.");
    } catch {
      toast.error("Couldn't copy that.");
    }
  }

  function submitReport() {
    startTransition(async () => {
      const res = await reportMessage(messageId, reason);
      if (!res.ok) {
        haptic("error");
        toast.error(res.message);
        return;
      }
      haptic("success");
      toast.success(res.message);
      close();
    });
  }

  if (reporting) {
    return (
      <form
        className="w-64 max-w-[calc(100vw-4rem)] space-y-2 p-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          submitReport();
        }}
      >
        <label
          htmlFor={`report-${messageId}`}
          className="block text-[calc(13px*var(--text-scale,1))] font-medium text-ink"
        >
          Report this message
        </label>
        <Textarea
          id={`report-${messageId}`}
          autoFocus
          value={reason}
          maxLength={MAX_REPORT_REASON}
          onChange={(e) => setReason(e.target.value)}
          placeholder="What's wrong with it? (optional)"
          className="min-h-16 text-[calc(13px*var(--text-scale,1))]"
        />
        <p className="text-xs text-faint">
          An admin will see the message, who sent it, and your note.
        </p>
        <div className="flex justify-end gap-1.5">
          <button
            type="button"
            onClick={close}
            className={buttonClasses("ghost", "sm")}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending}
            className={buttonClasses("danger", "sm")}
          >
            {pending ? "Reporting…" : "Report"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <>
      {onReply && (
        <button
          type="button"
          role="menuitem"
          className={menuItemClass}
          onClick={() => {
            onReply();
            close();
          }}
        >
          <Reply className="size-3.5" aria-hidden />
          Reply
        </button>
      )}
      {body && (
        <button
          type="button"
          role="menuitem"
          className={menuItemClass}
          onClick={() => void copy()}
        >
          <Copy className="size-3.5" aria-hidden />
          Copy text
        </button>
      )}
      {canReport && (
        <button
          type="button"
          role="menuitem"
          className={menuItemClass}
          onClick={() => setReporting(true)}
        >
          <Flag className="size-3.5" aria-hidden />
          Report…
        </button>
      )}
    </>
  );
}
