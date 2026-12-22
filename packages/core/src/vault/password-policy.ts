import { COMMON_PASSWORDS } from "./common-passwords";
import { userErrorMessage } from "../models/user-errors";

const MIN_LENGTH = 12;

const COMMON_PASSWORD_SET = new Set(
  COMMON_PASSWORDS.map((password) => password.toLowerCase()),
);

/** Digits and symbols at the end, which people add to meet a length rule. */
const TRAILING_PADDING = /[^\p{L}]+$/u;

/**
 * A listed password, alone or padded at the end with digits and symbols
 * (`password1234`), or nothing but digits and symbols (`123456789012`).
 * Most listed passwords are under the minimum length, so the padded form
 * is the one that reaches this check.
 */
function isCommon(password: string): boolean {
  const lower = password.toLowerCase();
  const base = lower.replace(TRAILING_PADDING, "");
  return base === "" || COMMON_PASSWORD_SET.has(lower) || COMMON_PASSWORD_SET.has(base);
}

export type PasswordValidationResult =
  | { valid: true }
  | { valid: false; reason: string };

/**
 * Password policy for vault encryption: minimum 12 characters, rejected
 * if it matches a common/breached password. Callers must run this
 * before `encryptToEnvelope` — the envelope layer itself does not
 * re-check policy, since re-encryption (e.g. re-deriving on unlock) must
 * never be blocked by a policy that only applies at password-set time.
 */
export function validatePassword(password: string): PasswordValidationResult {
  if (password.length < MIN_LENGTH) {
    return {
      valid: false,
      reason: userErrorMessage("passwordTooShort", { min: MIN_LENGTH }),
    };
  }

  if (isCommon(password)) {
    return {
      valid: false,
      reason: userErrorMessage("passwordTooCommon"),
    };
  }

  return { valid: true };
}
