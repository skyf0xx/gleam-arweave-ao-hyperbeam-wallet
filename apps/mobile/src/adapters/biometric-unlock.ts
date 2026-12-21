import {
  AccessControl,
  BiometricAuthError,
  BiometryType,
  NativeBiometric,
} from "@capgo/capacitor-native-biometric";
import { BiometricError, type BiometricErrorReason } from "@gleam/app/src/biometrics/biometrics.ts";
import type {
  BiometricAvailability,
  BiometricUnlockPort,
  BiometryKind,
} from "@gleam/app/src/app-platform/types.ts";
import { t } from "@gleam/app/src/i18n/index.tsx";
import { pluginErrorCode } from "./plugin-error";
import { errorMessage } from "@gleam/core";

/**
 * The vault password is saved with `setCredentials` under `BIOMETRY_CURRENT_SET`.
 * It is read only with `getSecureCredentials`. The OS checks biometrics before it
 * releases the password, and discards the password when the enrolled biometrics change.
 * `getCredentials` skips that check. `verifyIdentity` returns only a boolean.
 */
const SERVER = "app.gleamwallet.vault-password";
const USERNAME = "gleam";
// The plugin's Android default is one try. One misread would end the prompt. Five is the most BiometricPrompt allows.
const MAX_ATTEMPTS = 5;

const KINDS: Partial<Record<BiometryType, BiometryKind>> = {
  [BiometryType.FACE_ID]: "faceId",
  [BiometryType.TOUCH_ID]: "touchId",
  [BiometryType.FINGERPRINT]: "fingerprint",
  [BiometryType.FACE_AUTHENTICATION]: "face",
  [BiometryType.IRIS_AUTHENTICATION]: "iris",
};

const REASONS: Partial<Record<BiometricAuthError, BiometricErrorReason>> = {
  [BiometricAuthError.USER_CANCEL]: "cancelled",
  [BiometricAuthError.SYSTEM_CANCEL]: "cancelled",
  [BiometricAuthError.APP_CANCEL]: "cancelled",
  [BiometricAuthError.USER_FALLBACK]: "cancelled",
  [BiometricAuthError.AUTHENTICATION_FAILED]: "failed",
  [BiometricAuthError.USER_LOCKOUT]: "lockout",
  [BiometricAuthError.USER_TEMPORARY_LOCKOUT]: "lockout",
  [BiometricAuthError.BIOMETRICS_UNAVAILABLE]: "unavailable",
  [BiometricAuthError.BIOMETRICS_NOT_ENROLLED]: "unavailable",
  [BiometricAuthError.PASSCODE_NOT_SET]: "unavailable",
  [BiometricAuthError.NO_PROTECTED_CREDENTIALS_FOUND]: "invalidated",
};

function reasonFor(error: unknown): BiometricErrorReason {
  const code = Number(pluginErrorCode(error));
  return (Number.isInteger(code) ? REASONS[code as BiometricAuthError] : undefined) ?? "unknown";
}

function messageOf(error: unknown): string {
  return errorMessage(error);
}

async function isSaved(): Promise<boolean> {
  return (await NativeBiometric.isCredentialsSaved({ server: SERVER })).isSaved;
}

async function remove(): Promise<void> {
  await NativeBiometric.deleteCredentials({ server: SERVER });
}

export function createBiometricUnlock(): BiometricUnlockPort {
  return {
    async availability(): Promise<BiometricAvailability> {
      const result = await NativeBiometric.isAvailable({ useFallback: false });
      // On Android, the key is bound to a CryptoObject. Only strong (Class 3)
      // biometrics can release it.
      if (result.isAvailable && result.strongBiometryIsAvailable) {
        return { available: true, kind: KINDS[result.biometryType] ?? "biometrics" };
      }
      if (result.errorCode === BiometricAuthError.BIOMETRICS_NOT_ENROLLED) return { available: false, reason: "not-enrolled" };
      if (result.errorCode === BiometricAuthError.PASSCODE_NOT_SET || !result.deviceIsSecure) {
        return { available: false, reason: "no-passcode" };
      }
      return { available: false, reason: "unavailable" };
    },

    isEnrolled: isSaved,

    async enrol(password) {
      try {
        await NativeBiometric.setCredentials({
          server: SERVER,
          username: USERNAME,
          password,
          accessControl: AccessControl.BIOMETRY_CURRENT_SET,
          authValidityDuration: 0,
          title: t("extension.biometricEnableTitle"),
          maxAttempts: MAX_ATTEMPTS,
        });
      } catch (error) {
        throw new BiometricError(reasonFor(error), messageOf(error));
      }
    },

    async readPassword() {
      try {
        const { password } = await NativeBiometric.getSecureCredentials({
          server: SERVER,
          reason: t("extension.biometricUnlockTitle"),
          title: t("extension.biometricUnlockTitle"),
          maxAttempts: MAX_ATTEMPTS,
        });
        return password;
      } catch (error) {
        let reason = reasonFor(error);
        // Android reports a key that new biometrics invalidated as a generic
        // failure. It deletes the stored credentials first.
        if (reason === "unknown" && !(await isSaved().catch(() => true))) reason = "invalidated";
        if (reason === "invalidated") await remove().catch(() => {});
        throw new BiometricError(reason, messageOf(error));
      }
    },

    remove,
  };
}
