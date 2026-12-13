"use client";

import { useEffect, useState } from "react";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Checkbox } from "@/components/ui/checkbox";
import { ListCell, ListGroup } from "@/components/ui/list-cell";
import { ToggleCell } from "@/components/account/toggle-cell";
import { buttonClasses } from "@/lib/utils";
import {
  isNativeApp,
  onNative,
  toNative,
  type NativeToWeb,
} from "@/lib/native-bridge";

type AppSettings = Extract<NativeToWeb, { type: "settings" }>;

/** Resolved on the server by the page (dict("en") on the team side). */
export type AppSettingsLabels = {
  title: string;
  lockFaceId: string;
  lockFingerprint: string;
  lockIris: string;
  lockNote: string;
  pushTitle: string;
  pushOn: string;
  pushOff: string;
  pushTurnOn: string;
  version: string;
};

/**
 * The app's answer to `getSettings`, kept fresh. Null on the website and until
 * the app has answered.
 */
function useAppSettings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    if (!isNativeApp()) return;
    const off = onNative("settings", setSettings);
    toNative({ type: "getSettings" });
    // "Turn on notifications" can send the user to the OS Settings app, and
    // the app has no signal for their return — so ask again whenever the page
    // becomes visible, and the status line catches up on its own.
    const onVisible = () => {
      if (document.visibilityState === "visible") toNative({ type: "getSettings" });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      off();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return settings;
}

function lockLabelFor(settings: AppSettings, labels: AppSettingsLabels) {
  return settings.biometrics === "faceId"
    ? labels.lockFaceId
    : settings.biometrics === "fingerprint"
      ? labels.lockFingerprint
      : settings.biometrics === "iris"
        ? labels.lockIris
        : null;
}

/**
 * Settings that belong to the iOS/Android app shell, not to the account: the
 * biometric lock, notification permission and the app version. The app owns
 * all three; this panel only asks (`getSettings`) and relays changes, and the
 * app answers every change with a fresh `settings` message.
 *
 * Renders NOTHING on the plain website — until the app has answered, there is
 * nothing true to show, so the panel appears only once `settings` arrives.
 */
export function AppSettingsPanel({ labels }: { labels: AppSettingsLabels }) {
  const settings = useAppSettings();

  if (!settings) return null;

  const lockLabel = lockLabelFor(settings, labels);

  return (
    <Panel>
      <PanelHeader title={labels.title} />
      <div className="space-y-4 p-4">
        {lockLabel && (
          <div className="min-w-0">
            <Checkbox
              checked={settings.appLock}
              onChange={(e) =>
                toNative({ type: "setAppLock", enabled: e.currentTarget.checked })
              }
              label={lockLabel}
              className="text-ink"
            />
            <p className="mt-0.5 text-[calc(13px*var(--text-scale,1))] text-faint">
              {labels.lockNote}
            </p>
          </div>
        )}

        <div
          className={
            lockLabel
              ? "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-4"
              : "flex flex-wrap items-center justify-between gap-x-4 gap-y-2"
          }
        >
          <div className="min-w-0">
            <p className="text-sm text-ink">{labels.pushTitle}</p>
            <p className="mt-0.5 text-[calc(13px*var(--text-scale,1))] text-faint">
              {settings.push === "granted" ? labels.pushOn : labels.pushOff}
            </p>
          </div>
          {settings.push !== "granted" && (
            <button
              type="button"
              onClick={() => toNative({ type: "requestPush" })}
              className={buttonClasses("outline", "sm")}
            >
              {labels.pushTurnOn}
            </button>
          )}
        </div>

        <p className="border-t border-line pt-3 text-xs text-faint">
          {labels.version} <span dir="ltr">{settings.version}</span>
        </p>
      </div>
    </Panel>
  );
}

/**
 * The same three facts as AppSettingsPanel, as the phone's grouped-list rows:
 * the lock as a toggle row, notifications with their one action at the row's
 * end, and the version as a plain value row. Also renders nothing until the
 * app answers.
 */
export function AppSettingsCells({ labels }: { labels: AppSettingsLabels }) {
  const settings = useAppSettings();
  if (!settings) return null;
  const lockLabel = lockLabelFor(settings, labels);

  return (
    <ListGroup header={labels.title}>
      {lockLabel && (
        <ToggleCell
          title={lockLabel}
          note={labels.lockNote}
          checked={settings.appLock}
          onChange={(enabled) => toNative({ type: "setAppLock", enabled })}
        />
      )}
      <ListCell
        title={labels.pushTitle}
        subtitle={settings.push === "granted" ? labels.pushOn : labels.pushOff}
        trailing={
          settings.push !== "granted" ? (
            <button
              type="button"
              onClick={() => toNative({ type: "requestPush" })}
              className={buttonClasses("outline", "sm")}
            >
              {labels.pushTurnOn}
            </button>
          ) : undefined
        }
      />
      <ListCell
        title={labels.version}
        trailing={<span dir="ltr">{settings.version}</span>}
      />
    </ListGroup>
  );
}
