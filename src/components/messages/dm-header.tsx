"use client";

import { useState, useTransition } from "react";
import { Ban, MoreHorizontal } from "lucide-react";
import { useLivePresence, type LiveState } from "@/lib/use-live-presence";
import { blockUser, unblockUser } from "@/lib/actions/messages/moderation";
import { haptic } from "@/lib/native-bridge";
import { buttonClasses, cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { ActionSheet, ConfirmSheet } from "@/components/ui/sheet";
import { NavAction, PageHeader } from "@/components/shell/page-header";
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
 * The DM thread's header — display-size name, status — with a LIVE presence
 * dot (ringed in their colour) and label, plus the "⋯" menu that holds
 * Block / Unblock (0089).
 *
 * A client island because presence is ephemeral socket state the server page
 * can't know. The gap it closes is a phone's: on md+ the thread list beside the
 * conversation carries a presence dot, but mobile hides that pane while a
 * thread is open (see MessagesPanes), so nothing on screen said whether the
 * person you were typing to was even here.
 *
 * PHONE: ONE BAR. The display header used to sit under the phone's nav bar as
 * a second header, eating ~90px of a chat that is all about vertical room. On
 * a phone the name, the back chevron (to /messages) and the ⋯ now live in the
 * nav bar through PageHeader, and the display header is hidden. Presence and
 * status text ride in the bar too, as its small second line (PageHeader
 * `subtitle`), so nothing sits between the bar and the first message: the
 * pane's height assumes only the nav bar above it. The ⋯ opens an
 * ActionSheet, then a ConfirmSheet, instead of the popover.
 *
 * DESKTOP is the header it always was. On a touch tablet (md+, no hover) its ⋯
 * opens the same sheets as the phone.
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
  const first = name.split(" ")[0];
  const [sheet, setSheet] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { run, pending } = useBlockToggle(partnerId, first, blocked);

  return (
    <>
      {/* Phone: the nav bar's title, presence line, back chevron and ⋯.
          md:hidden keeps the PageHeader's own desktop block out of the desktop
          layout, which has the display header below instead. */}
      <div className="md:hidden">
        <PageHeader
          title={statusEmoji ? `${name} ${statusEmoji}` : name}
          // A former member's thread says so at its foot ("This conversation
          // is closed…"), so a presence line would only repeat it.
          subtitle={
            former ? undefined : (
              <>
                {/* The dot sits beside the word it qualifies, as on desktop;
                    a lighter ring than the display header's, for an 11px line. */}
                <span
                  aria-hidden
                  className={cn(
                    "me-1.5 inline-block size-1.5 rounded-full align-middle ring-1 ring-offset-1 ring-offset-surface transition-colors duration-300 ease-mac",
                    DOT[state]
                  )}
                  style={{ ["--tw-ring-color" as string]: color }}
                />
                {LABEL[state]}
                {statusText && <span> · {statusText}</span>}
              </>
            )
          }
          back="/messages"
          actions={
            <NavAction
              label={`Actions for ${name}`}
              icon={<MoreHorizontal />}
              variant="ghost"
              onClick={() => setSheet(true)}
            />
          }
        />
      </div>

      {/* Desktop (and touch tablets): the display header. */}
      <header className="flex items-end gap-3 border-b border-line pb-4 pt-6 max-md:hidden md:pt-8">
        <div className="flex min-w-0 flex-1 items-end justify-between gap-3">
          {/* The name is display type in ink; the person's colour moves to the
              presence dot's ring, so it still travels with them from the list.
              Static: it used to rise on every thread switch, the same replay
              the app-wide header lost (no "page load" on navigation). */}
          <div className="min-w-0">
            <h1 className="truncate pb-[0.08em] text-[calc(28px*var(--text-scale,1))] leading-none font-semibold uppercase tracking-[-0.04em] text-ink md:text-[calc(36px*var(--text-scale,1))]">
              {name}
              {statusEmoji && (
                <span className="ms-2 align-middle text-[0.6em]" aria-hidden>
                  {statusEmoji}
                </span>
              )}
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
                  "No longer on the work team. You can still read this."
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
            triggerClassName="mb-0.5 touch:p-2"
            popoverClassName="w-auto min-w-48"
            onTouchOpen={() => setSheet(true)}
          >
            {(close) => (
              <BlockConfirm
                first={first}
                blocked={blocked}
                close={close}
                run={run}
                pending={pending}
              />
            )}
          </ActionMenu>
        </div>
      </header>

      {/* Touch: the ⋯ (nav bar on a phone, header on a tablet) opens these. */}
      <ActionSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title={name}
        actions={[
          {
            label: blocked ? `Unblock ${first}` : `Block ${first}`,
            icon: <Ban />,
            destructive: !blocked,
            onSelect: () => setConfirming(true),
          },
        ]}
      />
      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title={blocked ? `Unblock ${first}?` : `Block ${first}?`}
        message={blocked ? UNBLOCK_COPY : BLOCK_COPY}
        confirmLabel={blocked ? "Unblock" : "Block"}
        destructive={!blocked}
        pending={pending}
        onConfirm={() => run(() => setConfirming(false))}
      />
    </>
  );
}

const BLOCK_COPY =
  "You won't see their messages here or in the group chat, and neither of you can message the other. They won't be notified.";
const UNBLOCK_COPY =
  "You'll see their messages again, and you can message each other.";

/** Block or unblock, with the toast and haptic either way. Shared by the
    desktop popover's confirm and the touch ConfirmSheet. */
function useBlockToggle(partnerId: string, first: string, blocked: boolean) {
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function run(done: () => void) {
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
      done();
    });
  }

  return { run, pending };
}

/**
 * The desktop header menu body: one item, then a confirm in place. Mounted
 * only while the menu is open, so it always reopens on the item, never
 * mid-confirm.
 */
function BlockConfirm({
  first,
  blocked,
  close,
  run,
  pending,
}: {
  first: string;
  blocked: boolean;
  close: () => void;
  run: (done: () => void) => void;
  pending: boolean;
}) {
  const [confirming, setConfirming] = useState(false);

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
        {blocked ? UNBLOCK_COPY : BLOCK_COPY}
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
          onClick={() => run(close)}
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
