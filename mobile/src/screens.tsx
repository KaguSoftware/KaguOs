/**
 * Native full-screen overlays drawn on top of the WebView:
 *   LockScreen    App Lock: mark + "Unlock"
 *   PrivacyCover  plain black + mark while the app is inactive/backgrounded, so
 *                 the app-switcher snapshot doesn't show content
 *   ErrorScreen   offline / failed load, with Retry
 */
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";

import { COLORS } from "./config";

const MARK = require("../assets/splash-icon.png");

function Mark() {
  return <Image source={MARK} style={styles.mark} resizeMode="contain" accessibilityIgnoresInvertColors />;
}

function Button({ label, onPress, busy }: { label: string; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, pressed && styles.buttonPressed]}
    >
      {busy ? <ActivityIndicator color={COLORS.black} /> : <Text style={styles.buttonLabel}>{label}</Text>}
    </Pressable>
  );
}

export function LockScreen({ onUnlock, busy }: { onUnlock: () => void; busy: boolean }) {
  return (
    <View style={styles.overlay} accessibilityViewIsModal>
      <Mark />
      <Text style={styles.title}>KaguOs is locked</Text>
      <Button label="Unlock" onPress={onUnlock} busy={busy} />
    </View>
  );
}

export function PrivacyCover() {
  return (
    <View style={styles.overlay} pointerEvents="none">
      <Mark />
    </View>
  );
}

export function ErrorScreen({ offline, detail, onRetry }: { offline: boolean; detail?: string; onRetry: () => void }) {
  return (
    <View style={styles.overlay}>
      <Mark />
      <Text style={styles.title}>{offline ? "You're offline" : "Couldn't load KaguOs"}</Text>
      <Text style={styles.body}>
        {offline ? "KaguOs will reload as soon as you're back online." : detail || "Something went wrong reaching the server."}
      </Text>
      <Button label="Retry" onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLORS.black,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
  },
  mark: { width: 120, height: 120, marginBottom: 24 },
  title: { color: COLORS.text, fontSize: 20, fontWeight: "600", marginBottom: 8, textAlign: "center" },
  body: { color: COLORS.muted, fontSize: 15, lineHeight: 21, textAlign: "center", marginBottom: 8, maxWidth: 320 },
  button: {
    marginTop: 24,
    minWidth: 160,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 28,
    backgroundColor: COLORS.accent,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonPressed: { opacity: 0.8 },
  buttonLabel: { color: COLORS.black, fontSize: 16, fontWeight: "600" },
});
