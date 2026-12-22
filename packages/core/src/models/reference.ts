import type { Collectible } from "./collectible";

/** A change to a reference's target, sent by its controller. */
export interface ReferenceUpdate {
  /** The update message's id. */
  id: string;
  target: string;
  /** Seconds, as the sender wrote it. */
  timestamp: number;
  blockHeight?: number;
}

/** A `reference@1.0` message the wallet controls. */
export interface Reference {
  id: string;
  /** The newest valid target. Missing when no message carried one. */
  target?: string;
  /** The gateway host that serves this message by its byte offset, such as `392181333m.arweave.net`. */
  offsetName?: string;
  blockHeight?: number;
  /** Newest first. */
  updates: ReferenceUpdate[];
}

/** A reference as a gallery item, named by its host or, without one, by its id. */
export function referenceCollectible(reference: Reference): Collectible {
  const host = reference.offsetName;
  return { id: reference.id, name: host ?? reference.id, ticker: "", reference: host === undefined ? {} : { host } };
}
