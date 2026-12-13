import type { PortalDict as Dict } from "@/lib/i18n";
import type { DeleteAccountLabels } from "@/components/account/delete-account";
import type { AppSettingsLabels } from "@/components/account/app-settings";

/*
 * Label bundles for the two client panels both account pages render. Built on
 * the server from the page's dictionary (the team page passes dict("en")), so
 * the strings exist once, in lib/i18n.ts.
 */

export function deleteAccountLabels(t: Dict): DeleteAccountLabels {
  return {
    intro: t.accountDeleteIntro,
    details: t.accountDeleteDetails,
    password: t.accountDeletePassword,
    button: t.accountDeleteButton,
    confirm: t.accountDeleteConfirm,
    consequence: t.accountDeleteConsequence,
    cancel: t.cancel,
    close: t.close,
  };
}

export function appSettingsLabels(t: Dict): AppSettingsLabels {
  return {
    title: t.appSettingsTitle,
    lockFaceId: t.appLockFaceId,
    lockFingerprint: t.appLockFingerprint,
    lockIris: t.appLockIris,
    lockNote: t.appLockNote,
    pushTitle: t.appPushTitle,
    pushOn: t.appPushOn,
    pushOff: t.appPushOff,
    pushTurnOn: t.appPushTurnOn,
    version: t.appVersion,
  };
}
