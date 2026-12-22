/** Implemented by the extension's WebHID adapter. Core only builds and reads the raw device commands. */
export interface LedgerTransport {
  /** Rejects only on a transport failure, never on an error status from the device. */
  exchange(apdu: Uint8Array): Promise<Uint8Array>;
  close(): Promise<void>;
}
