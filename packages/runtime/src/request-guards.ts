import { dappError } from "./dapp-error";

export function requireWebOrigin(origin: unknown): string {
  if (typeof origin === "string") {
    try {
      const url = new URL(origin);
      if ((url.protocol === "https:" || url.protocol === "http:") && url.origin === origin) return origin;
    } catch {
      // Falls through to the error below.
    }
  }
  throw new Error(dappError("Expected a web origin such as https://example.com."));
}

/** Turns a missing `walletId` into a named rejection instead of letting `undefined` reach the key-session lookup. */
export function requireWalletId<T extends { walletId?: string }>(draft: T): T & { walletId: string } {
  if (!draft.walletId) {
    throw new Error(dappError("This action requires a wallet id."));
  }
  return draft as T & { walletId: string };
}
