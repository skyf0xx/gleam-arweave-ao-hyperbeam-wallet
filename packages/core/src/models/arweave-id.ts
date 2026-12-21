/** 43 base64url characters (a 32-byte value): an Arweave address, transaction id, AO process id, or ECDSA P-256 coordinate. */
export const ARWEAVE_ID = /^[A-Za-z0-9_-]{43}$/;

export function isArweaveId(value: string): boolean {
  return ARWEAVE_ID.test(value);
}
