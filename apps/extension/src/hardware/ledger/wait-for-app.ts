import {
  LedgerError,
  type LedgerAppVersion,
  type LedgerArweaveClient,
} from "@gleam/core";
import { errorText } from "@gleam/app/src/i18n/errors.ts";
import { t } from "@gleam/app/src/i18n/index.tsx";

export class LedgerCancelled extends Error {
  constructor() {
    super("Cancelled.");
    this.name = "LedgerCancelled";
  }
}

export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new LedgerCancelled());
    const onAbort = () => {
      clearTimeout(timer);
      reject(new LedgerCancelled());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function ledgerErrorText(error: unknown): string {
  return errorText(error) || t("extension.ledgerError");
}

export type LedgerWaitReason = "app" | "key";

export interface WaitForLedgerAppOptions {
  signal: AbortSignal;
  pollMs: number;
  appTimeoutMs: number;
  keyTimeoutMs: number;
  onWaiting(reason: LedgerWaitReason): void;
  appTimeoutMessage: string;
}

// 0x6987 means the app is still making its RSA key. That can take minutes on first launch. A locked device or the dashboard means the app is not open yet.
export async function waitForLedgerApp(
  client: LedgerArweaveClient,
  {
    signal,
    pollMs,
    appTimeoutMs,
    keyTimeoutMs,
    onWaiting,
    appTimeoutMessage,
  }: WaitForLedgerAppOptions,
): Promise<LedgerAppVersion> {
  let deadline = Date.now() + appTimeoutMs;
  let keyWait = false;
  for (;;) {
    try {
      return await client.getVersion();
    } catch (error) {
      if (signal.aborted) throw new LedgerCancelled();
      if (!(error instanceof LedgerError)) throw error;
      if (error.code === "key-not-ready") {
        if (!keyWait) {
          keyWait = true;
          deadline = Date.now() + keyTimeoutMs;
        }
        onWaiting("key");
      } else if (
        error.code === "app-not-open" ||
        error.code === "device-locked"
      ) {
        if (!keyWait) onWaiting("app");
      } else {
        throw error;
      }
      if (Date.now() >= deadline) {
        throw keyWait ? error : new LedgerError(error.code, appTimeoutMessage);
      }
      await abortableSleep(pollMs, signal);
    }
  }
}
