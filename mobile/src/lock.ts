/**
 * App Lock (Face ID / fingerprint) storage and the biometric prompt.
 */
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";

const APP_LOCK_KEY = "app-lock";

export type Biometrics = "faceId" | "fingerprint" | "iris" | null;

export async function getAppLock(): Promise<boolean> {
  return (await SecureStore.getItemAsync(APP_LOCK_KEY)) === "1";
}

export async function storeAppLock(enabled: boolean): Promise<void> {
  if (enabled) await SecureStore.setItemAsync(APP_LOCK_KEY, "1");
  else await SecureStore.deleteItemAsync(APP_LOCK_KEY);
}

/** Which biometric the device can use right now (hardware present AND enrolled), else null. */
export async function getBiometrics(): Promise<Biometrics> {
  const [hasHardware, isEnrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  if (!hasHardware || !isEnrolled) return null;
  const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
  const T = LocalAuthentication.AuthenticationType;
  if (types.includes(T.FACIAL_RECOGNITION)) return "faceId";
  if (types.includes(T.FINGERPRINT)) return "fingerprint";
  if (types.includes(T.IRIS)) return "iris";
  return null;
}

/**
 * One biometric prompt. Falls back to the device passcode (disableDeviceFallback
 * false), so a failed Face ID never locks someone out of their own app.
 */
export async function authenticate(promptMessage = "Unlock KaguOs"): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: "Cancel",
      disableDeviceFallback: false,
    });
    return result.success;
  } catch {
    return false;
  }
}
