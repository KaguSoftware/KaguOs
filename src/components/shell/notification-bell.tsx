"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, Check, Trash2 } from "lucide-react";
import { clearAll, markAllRead } from "@/lib/actions/notifications";
import { useAction } from "@/lib/use-action";
import { useIsTouch } from "@/lib/use-touch";
import { isPlainClick, usePendingPush } from "@/components/shell/route-progress";
import { ConfirmSheet, Sheet } from "@/components/ui/sheet";
import { buttonClasses, cn, formatRelative } from "@/lib/utils";
import type { MembersMap, Notification } from "@/lib/types";

/*
 * Desktop: a 320px tray hung off the bell, as it always was.
 * Touch: a full-height bottom sheet (ui/sheet.tsx). The tray was lopsided on a
 * phone and its rows were 13px lines with no pressed state. The sheet portals
 * to <body>, which matters: on a phone the bell sits in the nav bar, whose
 * backdrop-filter traps any `position: fixed` child inside the bar.
 */
export function NotificationBell({
  notifications,
  members,
  align = "right",
}: {
  notifications: Notification[];
  members: MembersMap;
  /** Which edge the tray anchors to. In the narrow desktop sidebar use
   *  "left" so the 320px tray opens into the content, not off-screen. */
  align?: "left" | "right";
}) {
  const router = useRouter();
  const push = usePendingPush();
  const { run } = useAction();
  const touch = useIsTouch();
  const [open, setOpen] = useState(false);
  // Touch: "Clear all" sits next to Done in the thumb zone and deletes every
  // notification, so it asks first. Desktop's small "Clear" in the tray's
  // header corner stays a single click, as it always was.
  const [confirmingClear, setConfirmingClear] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const unread = notifications.filter((n) => !n.read_at).length;

  // Outside-click and Escape for the desktop tray only. The sheet has its own
  // (and lives in a portal, so every tap inside it would count as "outside").
  useEffect(() => {
    if (!open || touch) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, touch]);

  // Opening the tray marks everything read.
  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && unread > 0) {
      run(() => markAllRead(), { onSuccess: () => router.refresh() });
    }
  }

  // Following a notification closes the sheet or tray, which unmounts the
  // link, so a <LinkPending /> inside it would drop the progress bar after
  // the close animation. The bell stays mounted: it owns the pending push.
  // Modified clicks (new tab or window) are left to the browser.
  function follow(event: React.MouseEvent, href: string) {
    if (isPlainClick(event)) {
      event.preventDefault();
      push(href);
    }
    setOpen(false);
  }

  function clear() {
    run(() => clearAll(), { onSuccess: () => router.refresh() });
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-label={`Notifications${unread ? ` (${unread} unread)` : ""}`}
        aria-expanded={open}
        aria-haspopup={touch ? "dialog" : undefined}
        // Touch: the nav bar's 44px box with its 20px icon, and a pressed
        // state instead of the hover fill iOS never shows.
        className="chrome pressable relative rounded-md p-2 text-muted transition-colors duration-150 hover:bg-raised hover:text-ink touch:grid touch:size-11 touch:place-items-center touch:rounded-full touch:p-0 touch:text-ink"
      >
        <Bell className="size-4 touch:size-5" aria-hidden />
        {unread > 0 && (
          <span
            className="absolute -right-0.5 -top-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[calc(10px*var(--text-scale,1))] font-semibold leading-4 text-primary-ink touch:right-1.5 touch:top-1.5"
            aria-hidden
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {touch ? (
        <Sheet
          open={open}
          onClose={() => setOpen(false)}
          title="Notifications"
          size="full"
          flush
          footer={
            <div className={cn("grid gap-2", notifications.length > 0 && "grid-cols-2")}>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={() => setConfirmingClear(true)}
                  className={buttonClasses("danger", "md", "w-full text-base")}
                >
                  <Trash2 className="size-4" aria-hidden />
                  Clear all
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={buttonClasses("outline", "md", "w-full text-base")}
              >
                Done
              </button>
            </div>
          }
        >
          {notifications.length === 0 ? (
            <p className="flex items-center justify-center gap-2 px-4 py-16 text-center text-[calc(15px*var(--text-scale,1))] text-faint">
              <Check className="size-4" aria-hidden />
              You&apos;re all caught up.
            </p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {notifications.map((n) => {
                const actor = n.actor_id ? members[n.actor_id] : null;
                const href = n.href;
                const body = (
                  <>
                    {/* Unread is a dot as well as the tint: the tint alone is
                        too faint to read on a phone held at arm's length. */}
                    <span
                      aria-hidden
                      className={cn(
                        "mt-[0.45rem] size-2 shrink-0 rounded-full",
                        n.read_at ? "bg-transparent" : "bg-primary"
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-3 text-[calc(15px*var(--text-scale,1))] leading-snug text-ink">
                        {n.title}
                      </span>
                      <span className="mt-1 block truncate text-[calc(13px*var(--text-scale,1))] text-faint">
                        {actor && (
                          <span style={{ color: actor.color }}>{actor.name} · </span>
                        )}
                        {formatRelative(n.created_at)}
                      </span>
                    </span>
                  </>
                );
                const row = cn(
                  "flex min-h-14 w-full items-start gap-3 px-4 py-3 text-start",
                  !n.read_at && "bg-primary/5"
                );
                return (
                  <li key={n.id}>
                    {href ? (
                      <Link
                        href={href}
                        onClick={(event) => follow(event, href)}
                        className={cn(row, "chrome pressable-row transition-colors duration-150 [--row-pressed:var(--surface)]")}
                      >
                        {body}
                      </Link>
                    ) : (
                      <div className={row}>{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <ConfirmSheet
            open={confirmingClear}
            onClose={() => setConfirmingClear(false)}
            title="Clear all notifications?"
            message="Every notification here is deleted, read or not."
            confirmLabel="Clear all"
            destructive
            onConfirm={clear}
          />
        </Sheet>
      ) : (
        open && (
          <div
            className={cn(
              "absolute z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] animate-pop-in overflow-hidden rounded-lg border border-line bg-raised shadow-lg shadow-black/40",
              align === "left"
                ? "left-0 origin-top-left"
                : "right-0 origin-top-right"
            )}
          >
            <div className="flex items-center justify-between border-b border-line px-3 py-2">
              <span className="text-[calc(13px*var(--text-scale,1))] font-semibold text-ink">Notifications</span>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={clear}
                  className="inline-flex items-center gap-1 text-xs text-faint transition-colors hover:text-danger"
                >
                  <Trash2 className="size-3" aria-hidden />
                  Clear
                </button>
              )}
            </div>

            {notifications.length === 0 ? (
              <p className="flex items-center justify-center gap-1.5 px-3 py-8 text-center text-[calc(13px*var(--text-scale,1))] text-faint">
                <Check className="size-3.5" aria-hidden />
                You&apos;re all caught up.
              </p>
            ) : (
              <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                {notifications.map((n) => {
                  const actor = n.actor_id ? members[n.actor_id] : null;
                  const href = n.href;
                  const body = (
                    <div
                      className={cn(
                        "px-3 py-2.5 transition-colors duration-150 hover:bg-surface",
                        !n.read_at && "bg-primary/5"
                      )}
                    >
                      <p className="text-[calc(13px*var(--text-scale,1))] leading-snug text-ink">{n.title}</p>
                      <p className="mt-0.5 text-xs text-faint">
                        {actor && (
                          <span style={{ color: actor.color }}>{actor.name} · </span>
                        )}
                        {formatRelative(n.created_at)}
                      </p>
                    </div>
                  );
                  return (
                    <li key={n.id}>
                      {href ? (
                        <Link href={href} onClick={(event) => follow(event, href)}>
                          {body}
                        </Link>
                      ) : (
                        body
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )
      )}
    </div>
  );
}
