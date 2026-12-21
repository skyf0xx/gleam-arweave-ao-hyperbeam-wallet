import { concatBytes } from "../../models/bytes";
import { bigIntFromBytesLE, bigIntToBytesLE } from "./big-int";

type Bytes = Uint8Array<ArrayBuffer>;

const HARDENED = 0x80000000;
const ROOT_KEY = new TextEncoder().encode("ed25519 seed");
const MOD_2_256 = 1n << 256n;

async function hmac(hash: "SHA-256" | "SHA-512", key: Bytes, message: Bytes): Promise<Bytes> {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, message));
}

function le32(value: number): Bytes {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, true);
  return bytes;
}

/** m/44'/472'/N'/0'/0', every component hardened. */
function path(walletNumber: number): number[] {
  return [44, 472, walletNumber, 0, 0].map((index) => (HARDENED + index) >>> 0);
}

/**
 * The 32-byte wallet secret M of Permaweb Standard Seeds v1.0, section 5:
 * BIP32-Ed25519 hardened derivation as Ledger devices run it. This is
 * not SLIP-10. The caller zeroes the result.
 */
export async function walletSecret(seed: Bytes, walletNumber: number): Promise<Bytes> {
  const prefixedSeed = concatBytes(Uint8Array.of(1), seed);
  let chain = await hmac("SHA-256", ROOT_KEY, prefixedSeed);
  prefixedSeed.fill(0);
  let node = await hmac("SHA-512", ROOT_KEY, seed);
  // The loop re-hashes all 64 bytes and leaves the chain code alone.
  while ((node[31]! & 0x20) !== 0) node = await hmac("SHA-512", ROOT_KEY, node);
  node[0]! &= 0xf8;
  node[31] = (node[31]! & 0x7f) | 0x40;
  let kL = node.slice(0, 32);
  let kR = node.slice(32, 64);
  node.fill(0);

  for (const index of path(walletNumber)) {
    const parent = concatBytes(kL, kR, le32(index));
    const z = await hmac("SHA-512", chain, concatBytes(Uint8Array.of(0), parent));
    const childChain = (await hmac("SHA-512", chain, concatBytes(Uint8Array.of(1), parent))).slice(32, 64);
    const zl = bigIntFromBytesLE(z.subarray(0, 28));
    const nextL = bigIntToBytesLE((8n * zl + bigIntFromBytesLE(kL)) % MOD_2_256, 32);
    const nextR = bigIntToBytesLE((bigIntFromBytesLE(z.subarray(32, 64)) + bigIntFromBytesLE(kR)) % MOD_2_256, 32);
    for (const used of [parent, z, kL, kR, chain]) used.fill(0);
    [kL, kR, chain] = [nextL, nextR, childChain];
  }
  kR.fill(0);
  chain.fill(0);
  return kL;
}
