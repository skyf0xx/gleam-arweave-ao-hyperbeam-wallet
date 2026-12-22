import type { BackupProvider } from "../models/backup";

/**
 * One file in the user's own cloud account: a Google Drive app folder,
 * or iCloud on iOS. This port only moves bytes. It knows nothing about
 * their contents. Whatever it returns is untrusted until the caller decrypts it.
 */
export interface CloudFilePort {
  readonly provider: BackupProvider;
  /**
   * Whether the account can be reached. With `interactive` false, it
   * never shows UI, and resolves false if UI would be needed.
   */
  signIn(interactive: boolean): Promise<boolean>;
  read(): Promise<{ bytes: Uint8Array<ArrayBuffer>; updatedAt: number } | null>;
  write(bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  remove(): Promise<void>;
  revoke(): Promise<void>;
}
