"use client";

import { useState, useTransition } from "react";
import { Ban } from "lucide-react";
import { useLivePresence, type LiveState } from "@/lib/use-live-presence";
import { blockUser, unblockUser } from "@/lib/actions/messages";
import { haptic } from "@/lib/native-bridge";
import { buttonClasses, cn } from "@/lib/utils";
import { RiseText } from "@/components/ui/rise-text";
import { useToast } from "@/components/ui/toast";
import { ActionMenu, menuItemClass } from "@/components/messages/action-menu";

/** Same vocabulary as the thread list and the sidebar presence panel. */
const DOT: Record<LiveState, string> = {
  online: "bg-primary",
  away: "bg-amber",
  offline: "bg-line-strong",
};

const LABEL: Record<LiveState, string> = {
  online: "Online",
  away: "Away",
  offline: "Offline",
};

/**
 * The DM header's identity block — display-size name, status — with a LIVE
 * presence dot (ringed in their colour) and label, plus the "⋯" menu that
 * holds Block / Unblock (0089).
 *
 * A client island because presence is ephemeral socket state the server page
 * can't know. The gap it closes is a phone's: on md+ the thread list beside the
 * conversation carries a presence dot, but mobile hides that pane while a
 * thread is open (see MessagesPanes), so nothing on screen said whether the
 * person you were typing to was even here.
 */
export function DmHeader({
  meId,
  partnerId,
  name,
  color,
  statusEmoji,
  statusText,
  former,
  blocked,
}: {
  meId: string;
  partnerId: string;
  name: string;
  color: string;
  statusEmoji: string | null;
  statusText: string | null;
  /** No longer on the work team — they can't be "here", so no dot, no label. */
  former: boolean;
  /** I have blocked them (0089). */
  blocked: boolean;
}) {
  const live = useLivePresence(meId);
  const state: LiveState = live[partnerId] ?? "offline";

  return (
    <div className="flex min-w-0 flex-1 items-end justify-between gap-3">
      {/* The name is display type in ink; the person's colour moves to the
          presence dot's ring, so it still travels with them from the list. */}
      <div className="min-w-0">
        <h1 className="text-[calc(28px*var(--text-scale,1))] leading-none font-semibold uppercase tracking-[-0.04em] text-ink md:text-[calc(36px*var(--text-scale,1))]">
          <RiseText innerClassName="truncate">
            {name}
            {statusEmoji && (
              <span className="ml-2 align-middle text-[0.6em]" aria-hidden>
                {statusEmoji}
              </span>
            )}
          </RiseText>
        </h1>
        <p className="mt-1.5 flex min-w-0 items-center gap-2 text-[calc(12px*var(--text-scale,1))] text-faint">
          {!former && (
            <span
              aria-hidden
              className={cn(
                "size-2 shrink-0 rounded-full ring-2 ring-offset-2 ring-offset-bg transition-colors duration-300 ease-mac",
                DOT[state]
              )}
              style={{ ["--tw-ring-color" as string]: color }}
            />
          )}
          <span className="truncate">
            {former ? (
              "No longer on the work team — you can still read this."
            ) : (
              <>
                {LABEL[state]}
                {statusText && <span> · {statusText}</span>}
              </>
            )}
          </span>
        </p>
      </div>
      <ActionMenu
        label={`Actions for ${name}`}
        triggerClassName="mb-0.5 [@media(hover:none)]:p-2"
        popoverClassName="w-auto min-w-48"
      >
        {(close) => (
          <BlockConfirm
            partnerId={partnerId}
            name={name}
            blocked={blocked}
            close={close}
          />
        )}
      </ActionMenu>
    </div>
  );
}

/**
 * The header menu body: one item, then a confirm in place. Mounted only while
 * the menu is open, so it always reopens on the item, never mid-confirm.
 */
function BlockConfirm({
  partnerId,
  name,
  blocked,
  close,
}: {
  partnerId: string;
  name: string;
  blocked: boolean;
  close: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();
  const first = name.split(" ")[0];

  function run() {
    startTransition(async () => {
      const res = blocked
        ? await unblockUser(partnerId)
        : await blockUser(partnerId);
      if (!res.ok) {
        haptic("error");
        toast.error(res.message);
        return;
      }
      haptic("success");
      toast.success(blocked ? `Unblocked ${first}.` : `Blocked ${first}.`);
      close();
    });
  }

  if (!confirming)
    return (
      <button
        type="button"
        role="menuitem"
        className={menuItemClass}
        onClick={() => setConfirming(true)}
      >
        <Ban className="size-3.5" aria-hidden />
        {blocked ? `Unblock ${first}…` : `Block ${first}…`}
      </button>
    );

  return (
    <div
      role="group"
      aria-label={blocked ? `Unblock ${first}?` : `Block ${first}?`}
      className="w-64 max-w-[calc(100vw-4rem)] space-y-2 p-1.5"
    >
      <p className="text-[calc(13px*var(--text-scale,1))] font-medium text-ink">
        {blocked ? `Unblock ${first}?` : `Block ${first}?`}
      </p>
      <p className="text-xs leading-relaxed text-faint">
        {blocked
          ? "You'll see their messages again, and you can message each other."
          : "You won't see their messages here or in the group chat, and neither of you can message the other. They won't be notified."}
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
          type="button"
          autoFocus
          disabled={pending}
          onClick={run}
          className={buttonClasses(blocked ? "outline" : "danger", "sm")}
        >
          {pending
            ? blocked
              ? "Unblocking…"
              : "Blocking…"
            : blocked
              ? "Unblock"
              : "Block"}
        </button>
      </div>
    </div>
  );
}
