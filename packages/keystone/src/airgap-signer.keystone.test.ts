import { describe, expect, it } from "vitest";
import { ArweaveSignRequest, SaltLen, SignType } from "@keystonehq/bc-ur-registry-arweave";
import { UR, URDecoder, type UREncoder } from "@ngraveio/bc-ur";
import { bytesToBase64Url } from "@gleam/core";
import {
  airgapAccountEncoder,
  airgapSignatureEncoder,
  decodeAirgapSignRequest,
  UnsupportedAirgapRequestError,
} from "./airgap-signer";
import { decodeKeystoneAccount } from "./decode-account";
import { buildKeystoneSignRequest, decodeKeystoneSignature } from "./sign-request";

const xfp = "ba7816bf";
const publicKey = Buffer.from(Array.from({ length: 512 }, (_, i) => (i * 7 + 3) % 256)).toString("base64url");
const requestId = "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d";

function scan(encoder: UREncoder): UR {
  const decoder = new URDecoder();
  for (let i = 0; i < 1000 && !decoder.isComplete(); i++) decoder.receivePart(encoder.nextPart());
  expect(decoder.isSuccess()).toBe(true);
  return decoder.resultUR();
}

describe("Airgap mode speaks the browser's Keystone QR protocol", () => {
  it("shows a pairing QR the browser's Keystone connect flow reads", () => {
    expect(decodeKeystoneAccount(scan(airgapAccountEncoder({ publicKey, xfp })))).toEqual({ publicKey, xfp });
  });

  it("reads the sign request the browser builds", () => {
    const message = new TextEncoder().encode("Sign in");
    const { ur } = buildKeystoneSignRequest({ kind: "message", data: bytesToBase64Url(message) }, xfp, requestId);
    expect(decodeAirgapSignRequest(ur)).toEqual({
      kind: "message",
      data: bytesToBase64Url(message),
      xfp,
      saltLength: 32,
      requestId: requestId.replace(/-/g, ""),
    });

    const item = new Uint8Array([1, 0, 2, 3]);
    expect(decodeAirgapSignRequest(buildKeystoneSignRequest({ kind: "dataItem", raw: bytesToBase64Url(item) }, xfp).ur)).toMatchObject({
      kind: "dataItem",
      data: bytesToBase64Url(item),
    });
  });

  it("answers with a signature the browser accepts for that request", () => {
    const signature = Buffer.alloc(512, 7).toString("base64url");
    const answer = scan(airgapSignatureEncoder({ signature, requestId: requestId.replace(/-/g, "") }));
    expect(decodeKeystoneSignature(answer, requestId)).toBe(signature);
    expect(() => decodeKeystoneSignature(answer, "00000000-0000-4000-8000-000000000000")).toThrow("different request");
  });

  it("refuses a QR that isn't a sign request it can read", () => {
    expect(() => decodeAirgapSignRequest(new UR(Buffer.from([0x01]), "arweave-signature"))).toThrow(UnsupportedAirgapRequestError);
    expect(() => decodeAirgapSignRequest(new UR(Buffer.from([0xff]), "arweave-sign-request"))).toThrow(UnsupportedAirgapRequestError);
    const unknownType = ArweaveSignRequest.constructArweaveRequest(Buffer.from("x"), xfp, 9 as SignType, SaltLen.Digest).toUR();
    expect(() => decodeAirgapSignRequest(unknownType as UR)).toThrow(UnsupportedAirgapRequestError);
  });
});
