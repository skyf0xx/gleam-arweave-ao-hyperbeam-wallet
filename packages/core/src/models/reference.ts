import type { Collectible } from "./collectible";

/** A `reference@1.0` message the wallet controls. */
export interface Reference {
  id: string;
  /** The gateway host that serves this message by its byte offset, such as `392181333m.arweave.net`. */
  offsetName?: string;
  blockHeight?: number;
}

/** A reference as a gallery item, named by its host or, without one, by its id. */
export function referenceCollectible(reference: Reference): Collectible {
  const host = reference.offsetName;
  return { id: reference.id, name: host ?? reference.id, ticker: "", reference: host === undefined ? {} : { host } };
}
