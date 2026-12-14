import { describe, expect, it } from "vitest";
import type { ArweaveTransactionJson, UnsignedPayload } from "@gleam/core";
import { buildUnsignedDataItem } from "@gleam/core/src/arweave/data-item.ts";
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

function dataItem(anchor?: string): UnsignedPayload {
  return { kind: "dataItem", raw: buildUnsignedDataItem(OWNER, { target: TARGET, tags: TAGS, data: DATA, anchor }) };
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

describe("assertPreparedMatches: the approval picks the payload kind", () => {
  it("accepts a bundled dispatch as a data item without an anchor", () => {
    expect(() => assertPreparedMatches(request("dispatch"), [dataItem()], ADDRESS)).not.toThrow();
    expect(() => assertPreparedMatches(request("dispatch"), [dataItem("n".repeat(32))], ADDRESS)).toThrow(/doesn't match/);
  });

  it("refuses a data item for a dispatch approved with a fee and an amount", () => {
    const approved = request("dispatch", { quantity: "1", reward: "100" });
    expect(() => assertPreparedMatches(approved, [dataItem()], ADDRESS)).toThrow();
    expect(() => assertPreparedMatches(approved, [transaction({ quantity: "1" })], ADDRESS)).not.toThrow();
  });

  it("refuses a transaction for a dispatch approved as bundled", () => {
    expect(() => assertPreparedMatches(request("dispatch"), [transaction()], ADDRESS)).toThrow();
  });

  it("refuses a sign approved without a fee, whatever the builder made", () => {
    expect(() => assertPreparedMatches(request("sign"), [transaction()], ADDRESS)).toThrow(/doesn't match/);
    expect(() => assertPreparedMatches(request("sign"), [dataItem()], ADDRESS)).toThrow(/doesn't match/);
  });

  it("refuses a sign whose reward differs from the approved fee", () => {
    expect(() => assertPreparedMatches(request("sign", { reward: "100" }), [transaction()], ADDRESS)).not.toThrow();
    expect(() => assertPreparedMatches(request("sign", { reward: "100" }), [transaction({ reward: "999" })], ADDRESS)).toThrow(/doesn't match/);
  });
});
