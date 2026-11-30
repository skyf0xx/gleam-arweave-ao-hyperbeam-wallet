import { describe, expect, it } from "vitest";
import { bytesToBase64Url } from "../vault/base64";
import { airgapFingerprint } from "./fingerprint";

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
