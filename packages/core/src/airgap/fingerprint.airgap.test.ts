import { describe, expect, it } from "vitest";
import { bytesToBase64Url } from "../vault/base64";
import { airgapFingerprint, isAirgapWallet } from "./fingerprint";

describe("airgapFingerprint", () => {
  it("is the first 4 bytes of SHA-256 over the modulus, in hex", async () => {
    // SHA-256("abc") starts ba7816bf.
    expect(await airgapFingerprint(bytesToBase64Url(new TextEncoder().encode("abc")))).toBe("ba7816bf");
  });

  it("differs between keys", async () => {
    const a = await airgapFingerprint(bytesToBase64Url(new Uint8Array(512).fill(1)));
    const b = await airgapFingerprint(bytesToBase64Url(new Uint8Array(512).fill(2)));
    expect(a).toMatch(/^[0-9a-f]{8}$/);
    expect(a).not.toBe(b);
  });
});

describe("isAirgapWallet", () => {
  const publicKey = bytesToBase64Url(new Uint8Array(512).fill(7));

  it("is true for a Keystone-type wallet whose xfp is its key's fingerprint", async () => {
    const xfp = await airgapFingerprint(publicKey);
    expect(await isAirgapWallet({ method: "keystone", device: { kind: "keystone", xfp }, publicKey })).toBe(true);
    expect(await isAirgapWallet({ method: "keystone", device: { kind: "keystone", xfp: xfp.toUpperCase() }, publicKey })).toBe(true);
  });

  it("is false for a Keystone's BIP-32 fingerprint", async () => {
    expect(await isAirgapWallet({ method: "keystone", device: { kind: "keystone", xfp: "f23f9fd2" }, publicKey })).toBe(false);
  });

  it("is false for other wallet types and an unreadable key", async () => {
    expect(await isAirgapWallet({ method: "ledger", device: { kind: "ledger" }, publicKey })).toBe(false);
    expect(await isAirgapWallet({ method: "jwk", publicKey })).toBe(false);
    expect(await isAirgapWallet({ method: "keystone", device: { kind: "keystone", xfp: "00000000" }, publicKey: "!!" })).toBe(false);
  });
});
