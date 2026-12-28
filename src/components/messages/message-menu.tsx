"use client";

import { useState, useTransition } from "react";
import { Copy, Flag, Loader2, Reply } from "lucide-react";
import { reportMessage } from "@/lib/actions/messages/moderation";
import { haptic } from "@/lib/native-bridge";
import { useToast } from "@/components/ui/toast";
import { Textarea } from "@/components/ui/input";
import { ActionSheet, Sheet, type SheetAction } from "@/components/ui/sheet";
import { ActionMenu, menuItemClass } from "@/components/messages/action-menu";
import { MAX_REPORT_REASON } from "@/components/messages/moderation";
import { isTouchDevice } from "@/lib/use-touch";
import { buttonClasses } from "@/lib/utils";

/**
 * The per-bubble "⋯" menu: Reply, Copy text, Report.
 *
 * It replaced a hover-only Reply button, which a touch screen could never
 * reach. Quiet on a desktop (faint at rest, full on bubble hover or focus).
 *
 * On touch the menu is a long-press on the bubble (see use-bubble-press.ts and
 * MessageActionSheet below), so the button is visually hidden there: a ⋯ beside
 * every line was clutter a phone doesn't need. The visible touch path without
 * the gesture is a tap on the bubble, which shows its time and a ⋯ beside it
 * (thread.tsx) opening the same sheet. This one stays in the accessibility
 * tree, so VoiceOver and Switch Control still reach the same sheet without the
 * gesture; tapping it calls `onOpenSheet` instead of opening the popover.
 */
export function MessageMenu({
  messageId,
  body,
  senderLabel,
  onReply,
  canReport,
  align,
  onOpenSheet,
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
  /** Touch: open the thread's MessageActionSheet for this line. */
  onOpenSheet: () => void;
}) {
  return (
    <ActionMenu
      label={`Message actions for ${senderLabel}`}
      align={align}
      triggerClassName="mb-1 opacity-30 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100 touch:sr-only"
      popoverClassName="w-auto min-w-48"
      onTouchOpen={onOpenSheet}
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
          // Mounted only once the menu opens (never in the server render), so
          // reading the device here can't cause a hydration mismatch. No
          // keyboard thrown up on touch before the form has been read.
          autoFocus={!isTouchDevice()}
          value={reason}
          maxLength={MAX_REPORT_REASON}
          onChange={(e) => setReason(e.target.value)}
          placeholder="What's wrong with it? (optional)"
          className="min-h-16 text-[calc(13px*var(--text-scale,1))] touch:text-base"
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

/**
 * The touch version of the menu: the same three actions as an iOS action
 * sheet, opened by long-pressing a bubble (or by the visually hidden ⋯ for
 * assistive tech). The thread renders ONE of these and points it at whichever
 * line was pressed, rather than mounting a sheet per bubble.
 *
 * Report opens its own sheet with the reason field. It never auto-focuses the
 * field: on a phone that would throw the keyboard up before the person has
 * read what the sheet is for.
 */
export function MessageActionSheet({
  open,
  onClose,
  title,
  messageId,
  body,
  onReply,
  canReport,
}: {
  open: boolean;
  onClose: () => void;
  /** "Sara · 14:32": who and when, which a phone can't hover to find out. */
  title: string;
  messageId: string;
  body: string;
  onReply?: () => void;
  canReport: boolean;
}) {
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(body);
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
      setReporting(false);
    });
  }

  // ActionSheet gives the light haptic and closes itself before onSelect.
  const actions: SheetAction[] = [];
  if (onReply) actions.push({ label: "Reply", icon: <Reply />, onSelect: onReply });
  if (body) actions.push({ label: "Copy text", icon: <Copy />, onSelect: () => void copy() });
  if (canReport)
    actions.push({
      label: "Report…",
      icon: <Flag />,
      destructive: true,
      onSelect: () => {
        setReason("");
        setReporting(true);
      },
    });

  return (
    <>
      <ActionSheet open={open} onClose={onClose} title={title} actions={actions} />
      <Sheet
        open={reporting}
        onClose={() => {
          if (!pending) setReporting(false);
        }}
        dismissible={!pending}
        title="Report this message"
        className="md:max-w-sm"
        footer={
          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={pending}
              aria-busy={pending || undefined}
              onClick={submitReport}
              className={buttonClasses("danger", "md", "w-full text-base")}
            >
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {pending ? "Reporting…" : "Report"}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => setReporting(false)}
              className={buttonClasses("outline", "md", "w-full text-base")}
            >
              Cancel
            </button>
          </div>
        }
      >
        <div className="space-y-2 pb-1">
          <label htmlFor={`report-sheet-${messageId}`} className="sr-only">
            Reason
          </label>
          <Textarea
            id={`report-sheet-${messageId}`}
            value={reason}
            maxLength={MAX_REPORT_REASON}
            onChange={(e) => setReason(e.target.value)}
            placeholder="What's wrong with it? (optional)"
            enterKeyHint="done"
            className="min-h-24"
          />
          <p className="text-[calc(13px*var(--text-scale,1))] text-faint">
            An admin will see the message, who sent it, and your note.
          </p>
        </div>
      </Sheet>
    </>
  );
}
