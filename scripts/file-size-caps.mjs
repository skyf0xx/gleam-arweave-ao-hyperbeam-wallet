// @ts-check
export const MAX_LINES = 400;
/** @type {Record<string, number>} */
export const FILE_SIZE_CAPS = {
  // One state machine over the pending approvals.
  "packages/runtime/src/handlers/approval.ts": 917,
  // The rest handles key material. It stays in the one file the signer fence allows.
  "packages/runtime/src/handlers/wallet-lifecycle.ts": 536,
  // One function. It builds the handlers, then maps every protocol method onto them. The map closes over the handlers.
  "packages/runtime/src/create-runtime.ts": 418,
};
