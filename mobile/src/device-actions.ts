/**
 * Small native actions requested by the site over the bridge.
 */
import { File, Paths } from "expo-file-system";
import * as Haptics from "expo-haptics";
import * as Sharing from "expo-sharing";
import { Platform, Share } from "react-native";

/**
 * Save a generated file (e.g. a CSV export) and hand it to the share sheet,
 * where the user can "Save to Files", AirDrop, email it, etc. Blob/anchor
 * downloads don't work inside a WebView, so the site sends the body as base64.
 */
export async function saveAndShareFile(filename: string, mime: string, base64: string): Promise<void> {
  const safeName = filename.replace(/[\\/:*?"<>|]+/g, "_").slice(0, 120) || "download";
  const file = new File(Paths.cache, safeName);
  if (file.exists) file.delete();
  file.create();
  file.write(base64, { encoding: "base64" });
  if (!(await Sharing.isAvailableAsync())) return;
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: safeName });
}

/** The native share sheet. Android has no separate `url` field, so it rides in the message. */
export async function shareContent(input: { url?: string; title?: string; text?: string }): Promise<void> {
  const { url, title, text } = input;
  if (Platform.OS === "ios") {
    await Share.share(url ? { url, title, message: text } : { title, message: text ?? "" });
  } else {
    await Share.share({ title, message: [text, url].filter(Boolean).join("\n") });
  }
}

export async function haptic(style: "light" | "success" | "warning" | "error"): Promise<void> {
  switch (style) {
    case "light":
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case "success":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case "warning":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    case "error":
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}
