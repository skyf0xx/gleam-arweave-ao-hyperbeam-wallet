import { describe, expect, it } from "vitest";
import type { ArweaveTransactionJson, UnsignedPayload } from "@gleam/core";
import { bytesToBase64Url } from "@gleam/core/src/vault/base64.ts";
import { assertPreparedMatches } from "./approval-prepared";
import type { SigningRequestInput } from "./approval-types";

const OWNER = "o".repeat(683);
const TARGET = "rEcIpIeNt_AdDrEsS-0123456789abcdefghijklmno";
const ADDRESS = "a".repeat(43);
const encoder = new TextEncoder();
const DATA = encoder.encode("hello");
const TAGS = [{ name: "App-Name", value: "test" }];

function request(kind: "sign" | "dispatch", fields: Partial<SigningRequestInput> = {}): SigningRequestInput {
  return { kind, payload: DATA, tags: TAGS, target: TARGET, quantity: "0", ...fields };
}

function transaction(fields: Partial<ArweaveTransactionJson> = {}): UnsignedPayload {
  const encodeTag = ({ name, value }: { name: string; value: string }) => ({
    name: bytesToBase64Url(encoder.encode(name)),
    value: bytesToBase64Url(encoder.encode(value)),
  });
  return {
    kind: "transaction",
    transaction: {
      format: 2,
      id: "",
      last_tx: "b".repeat(64),
      owner: OWNER,
      tags: TAGS.map(encodeTag),
      target: TARGET,
      quantity: "0",
      data: bytesToBase64Url(DATA),
      data_size: String(DATA.byteLength),
      data_root: "",
      reward: "100",
      signature: "",
      ...fields,
    },
  };
}

describe("assertPreparedMatches: a transaction's reward", () => {
  it("refuses a sign approved without a fee", () => {
    expect(() => assertPreparedMatches(request("sign"), [transaction()], ADDRESS)).toThrow(/doesn't match/);
  });

  it("refuses a sign whose reward differs from the approved fee", () => {
    expect(() => assertPreparedMatches(request("sign", { reward: "100" }), [transaction()], ADDRESS)).not.toThrow();
    expect(() => assertPreparedMatches(request("sign", { reward: "100" }), [transaction({ reward: "999" })], ADDRESS)).toThrow(/doesn't match/);
  });
});
