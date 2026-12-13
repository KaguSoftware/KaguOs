"use client";

import { useSyncExternalStore } from "react";
import { Volume2 } from "lucide-react";
import { playChime, primeChime, useAlertPrefs } from "@/lib/chat-alerts";
import { Checkbox } from "@/components/ui/checkbox";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { ToggleCell } from "@/components/account/toggle-cell";
import { isNativeApp } from "@/lib/native-bridge";
import { buttonClasses, cn } from "@/lib/utils";

// isNativeApp() reads window, so it is a client-only fact: false on the server
// and during hydration, then the real answer, with no mismatch.
const subscribeNever = () => () => {};
function useNativeApp() {
  return useSyncExternalStore(subscribeNever, isNativeApp, () => false);
}

/**
 * Where message alerts live once the one-time prompt on Messages is gone.
 *
 * PER DEVICE, not per account — deliberately, and said so on screen. Both
 * settings are browser facts: a Notification grant belongs to this browser on
 * this machine, and syncing the chime to the profile would mean turning it off
 * on the laptop also turns it off on the desk machine you actually wanted it on.
 * So they're stored in `kagu:*` localStorage alongside the board filters and the
 * chat drafts, and the copy has to carry that, or "I turned this off" becomes a
 * bug report from the other machine.
 *
 * Inside the iOS/Android app the browser notification block does not apply
 * (permission, and the way back from a denial, belong to the OS and live in the
 * app settings panel below), so it is hidden there; only the chime stays.
 *
 * A denied permission is a dead end from here: browsers give a page no way back,
 * by design. All this can do is name the place that can.
 */
export function ChatAlertsForm() {
  const { sound, permission, setSound, ask } = useAlertPrefs();
  const native = useNativeApp();

  return (
    <div className="space-y-4 p-4">
      {!native && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="text-sm text-ink">Desktop notifications</p>
            <p className="mt-0.5 text-[calc(13px*var(--text-scale,1))] text-faint">
              {permission === "granted"
                ? "On. New messages show as a banner when KaguOs isn't in front of you."
                : permission === "denied"
                  ? "Blocked for this site. Your browser's site settings are the only place that can undo that."
                  : permission === "unsupported"
                    ? "This browser doesn't support desktop notifications."
                    : "Off. A banner when a message arrives while you're in another window."}
            </p>
          </div>
          {permission === "default" && (
            <button
              type="button"
              onClick={() => void ask()}
              className={buttonClasses("outline", "sm")}
            >
              Turn on
            </button>
          )}
        </div>
      )}

      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-x-4 gap-y-2",
          !native && "border-t border-line pt-4",
        )}
      >
        <div className="min-w-0">
          <Checkbox
            checked={sound}
            onChange={(e) => setSound(e.currentTarget.checked)}
            label="Play a sound for new messages"
            className="text-ink"
          />
          <p className="mt-0.5 text-[calc(13px*var(--text-scale,1))] text-faint">
            Plays unless you already have that conversation open in front of
            you.
          </p>
        </div>
        {/* Hearing it is the only way to judge it — and this click is a user
            gesture, so it also unlocks the audio context for the session. */}
        <button
          type="button"
          onClick={() => {
            primeChime();
            playChime();
          }}
          disabled={!sound}
          className={buttonClasses("ghost", "sm")}
        >
          <Volume2 className="size-3.5" aria-hidden />
          Play
        </button>
      </div>

      <p
        className={cn(
          "text-xs text-faint",
          !native && "border-t border-line pt-3",
        )}
      >
        {native
          ? "This setting applies to this device only."
          : "Both settings apply to this browser only. Each device you sign in on has its own."}
      </p>
    </div>
  );
}

/**
 * The same two settings as ChatAlertsForm, as the phone's grouped-list rows:
 * the sound as a toggle row with a row to hear it, and (on the website only)
 * the notification permission with its one action at the row's end. Same
 * store, same per-device rule, said in the group's footer.
 *
 * The notification row is left out where the browser has no notifications at
 * all (iPhone Safari outside a home-screen app): a row that can only say "not
 * here" is noise on a phone.
 */
export function ChatAlertsCells() {
  const { sound, permission, setSound, ask } = useAlertPrefs();
  const native = useNativeApp();

  return (
    <ListGroup
      header="Message alerts"
      footer={
        native
          ? "Applies to this device only."
          : "Applies to this browser only. Each device has its own."
      }
    >
      <ToggleCell
        title="Message sound"
        note="Plays unless that conversation is already open."
        checked={sound}
        onChange={setSound}
      />
      <ListCell
        title="Play the sound"
        leading={<Volume2 className="size-[18px]" aria-hidden />}
        disabled={!sound}
        onClick={() => {
          primeChime();
          playChime();
        }}
      />
      {!native && permission !== "unsupported" && (
        <ListCell
          title="Notifications"
          subtitle={
            permission === "granted"
              ? "On. New messages show as a banner when KaguOs isn't open."
              : permission === "denied"
                ? "Blocked for this site. Only your browser's settings can undo that."
                : "Off. A banner when a message arrives while KaguOs is in the background."
          }
          trailing={
            permission === "default" ? (
              <button
                type="button"
                onClick={() => void ask()}
                className={buttonClasses("outline", "sm")}
              >
                Turn on
              </button>
            ) : undefined
          }
        />
      )}
    </ListGroup>
  );
}
