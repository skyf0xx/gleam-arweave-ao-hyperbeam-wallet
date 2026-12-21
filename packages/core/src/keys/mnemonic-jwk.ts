import forge from "node-forge";
import type { JWKInterface } from "../models/wallet";
import { bytesToBase64Url } from "../vault/base64";

/**
 * Derives the same Arweave RSA-4096 key, byte for byte, that Wander and
 * arweave.app derive from a BIP-39 seed. Their library seeds a random
 * number generator with the seed and feeds it to forge's key generator
 * as its only source of randomness. This file reproduces that without
 * the library, so the only dependency is forge, pinned to an exact version.
 *
 * Forge looks for web workers and, if one is available, splits the
 * prime search across them. That search races, so the result would
 * depend on timing. The caller must run this somewhere web workers
 * don't exist. This function refuses to run otherwise.
 *
 * Forge's primality checks use `Math.random`, same as Wander does. The
 * result is effectively always the same, just not with mathematical certainty.
 *
 * This is slow: the prime search can take from a few seconds to over a minute.
 */
export async function jwkFromSeed(seed: Uint8Array): Promise<JWKInterface> {
  if (typeof (globalThis as { Worker?: unknown }).Worker !== "undefined") {
    throw new Error("Recovery-phrase keys must be derived where Worker is undefined, or the key would vary.");
  }
  const drbg = new HmacDrbg(seed);
  const keyPair = await new Promise<forge.pki.rsa.KeyPair>((resolve, reject) => {
    forge.pki.rsa.generateKeyPair(
      { bits: 4096, e: 0x10001, algorithm: "PRIMEINC", prng: { getBytesSync: (count: number) => drbg.generate(count) } },
      (error, pair) => (error ? reject(error) : resolve(pair)),
    );
  });
  drbg.clear();
  const key = keyPair.privateKey;
  return {
    kty: "RSA",
    e: bigIntegerToBase64Url(key.e),
    n: bigIntegerToBase64Url(key.n),
    d: bigIntegerToBase64Url(key.d),
    p: bigIntegerToBase64Url(key.p),
    q: bigIntegerToBase64Url(key.q),
    dp: bigIntegerToBase64Url(key.dP),
    dq: bigIntegerToBase64Url(key.dQ),
    qi: bigIntegerToBase64Url(key.qInv),
  };
}

function bigIntegerToBase64Url(value: forge.jsbn.BigInteger): string {
  const signed = value.toByteArray();
  let start = 0;
  while (start < signed.length - 1 && signed[start] === 0) start++;
  const bytes = Uint8Array.from(signed.slice(start), (byte) => byte & 0xff);
  return bytesToBase64Url(bytes);
}

/**
 * A standard HMAC-based random generator, seeded only by the mnemonic
 * seed, with no extra input. Bytes are encoded as forge's one-char-per-byte
 * strings, which is the format forge's random source expects.
 */
class HmacDrbg {
  private key: string;
  private value: string;

  constructor(seed: Uint8Array) {
    this.key = "\x00".repeat(32);
    this.value = "\x01".repeat(32);
    this.update(forge.util.binary.raw.encode(seed));
  }

  generate(count: number): string {
    let output = "";
    while (output.length < count) {
      this.value = this.hmac(this.value);
      output += this.value;
    }
    this.update();
    return output.slice(0, count);
  }

  clear(): void {
    this.key = "";
    this.value = "";
  }

  private hmac(...parts: string[]): string {
    const mac = forge.hmac.create();
    mac.start("sha256", this.key);
    for (const part of parts) mac.update(part);
    return mac.digest().getBytes();
  }

  private update(data?: string): void {
    this.key = this.hmac(this.value, "\x00", data ?? "");
    this.value = this.hmac(this.value);
    if (data === undefined) return;
    this.key = this.hmac(this.value, "\x01", data);
    this.value = this.hmac(this.value);
  }
}
