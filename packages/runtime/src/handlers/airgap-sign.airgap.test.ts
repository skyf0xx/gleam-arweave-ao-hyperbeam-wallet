import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addressFromOwner,
  AO_TOKEN,
  airgapFingerprint,
  base64UrlToBytes,
  bytesToBase64Url,
  readDataItemFields,
  verifyDeviceSignature,
  type AirgapSignRequest,
  type ArweaveTransactionJson,
} from "@gleam/core";
import { buildOwnershipTransaction } from "@gleam/core/src/points/index.ts";
import { generateJWK, Keyring } from "@gleam/core/signer";
import { buildUnsignedDataItem } from "@gleam/core/src/arweave/data-item.ts";
import { InMemoryStorage } from "../../testing";
import { AIRGAP_MODE_KEY } from "../storage-keys";
import { AirgapSignHandler } from "./airgap-sign";
import { createKeySession } from "./key-session";

const WALLET_ID = "wallet-1";
const RECIPIENT = "q8Vt".padEnd(43, "r");
const AO = AO_TOKEN.processId!;

const sessionStore = new InMemoryStorage();
const keySession = createKeySession({ sessionKeys: new Keyring(), storage: sessionStore });

let owner: string;
let otherOwner: string;
let xfp: string;
let storage: InMemoryStorage;
let handler: AirgapSignHandler;

beforeAll(async () => {
  const jwk = await generateJWK();
  owner = jwk.n;
  otherOwner = (await generateJWK()).n;
  xfp = await airgapFingerprint(owner);
  const address = await addressFromOwner(owner);
  sessionStore.entries.set("session:unlockedSession", {
    unlockedAt: Date.now(),
    lastActivityAt: Date.now(),
    autoLockTimeout: "never",
    unlockedWalletIds: [WALLET_ID],
  });
  sessionStore.entries.set("local:wallets", [{ id: WALLET_ID, method: "jwk", address, publicKey: owner }]);
  await keySession.cacheKey(WALLET_ID, jwk, address);
});

beforeEach(async () => {
  storage = new InMemoryStorage();
  const address = await addressFromOwner(owner);
  await storage.set("local:wallets", [record("jwk", address)]);
  await storage.set(AIRGAP_MODE_KEY, { enabled: true });
  handler = new AirgapSignHandler(storage, keySession);
});

function record(method: string, address: string) {
  return { id: WALLET_ID, method, address, publicKey: owner, name: "Starlight", createdAt: 0, updatedAt: 0, encryptedKeyfile: method === "jwk" ? {} : null };
}

const encode = (text: string) => new TextEncoder().encode(text);

function request(kind: AirgapSignRequest["kind"], bytes: Uint8Array, overrides: Partial<AirgapSignRequest> = {}): AirgapSignRequest {
  return { walletId: WALLET_ID, kind, data: bytesToBase64Url(bytes), xfp, saltLength: 32, ...overrides };
}

function aoTransfer(itemOwner = owner): Uint8Array {
  return buildUnsignedDataItem(itemOwner, {
    target: AO,
    data: encode("1234"),
    tags: [
      { name: "Data-Protocol", value: "ao" },
      { name: "Action", value: "Transfer" },
      { name: "Recipient", value: RECIPIENT },
      { name: "Quantity", value: "5000000000000" },
      { name: "X-Note", value: "hi" },
    ],
  });
}

function transaction(fields: Partial<ArweaveTransactionJson> = {}): ArweaveTransactionJson {
  return {
    format: 2,
    id: "",
    last_tx: "b".repeat(64),
    owner,
    tags: [{ name: bytesToBase64Url(encode("App-Name")), value: bytesToBase64Url(encode("Gleam")) }],
    target: RECIPIENT,
    quantity: "1000000000000",
    data: "",
    data_size: "0",
    data_root: "",
    reward: "5000",
    signature: "",
    ...fields,
  };
}

describe("Airgap signing: the phone signs exactly what its review showed", () => {
  it("reviews an AO transfer from the item's own bytes, and its signature covers those bytes", async () => {
    const raw = aoTransfer();
    const review = await handler.prepare(request("dataItem", raw));

    expect(review.summary).toEqual({ kind: "aoTransfer", process: AO, recipient: RECIPIENT, quantity: "5000000000000", dataSize: 4 });
    expect(review.dataPreview).toBe("1234");
    expect(review.tags).toEqual(readDataItemFields(raw).tags);

    const { signature } = await handler.sign({ id: review.id });
    expect(await verifyDeviceSignature({ kind: "dataItem", raw: new Uint8Array(raw) }, base64UrlToBytes(signature), owner)).toBe(true);
  });

  it("reviews a transaction's recipient, amount and fee, and signs that transaction", async () => {
    const tx = transaction();
    const review = await handler.prepare(request("transaction", encode(JSON.stringify({ ...tx, extra: "dropped" }))));

    expect(review.summary).toEqual({ kind: "transaction", recipient: RECIPIENT, quantity: "1000000000000", fee: "5000", dataSize: "0" });
    expect(review.tags).toEqual([{ name: "App-Name", value: "Gleam" }]);

    const { signature } = await handler.sign({ id: review.id });
    expect(await verifyDeviceSignature({ kind: "transaction", transaction: tx }, base64UrlToBytes(signature), owner)).toBe(true);
    const changed = transaction({ quantity: "1000000000001" });
    expect(await verifyDeviceSignature({ kind: "transaction", transaction: changed }, base64UrlToBytes(signature), owner)).toBe(false);
  });

  it("shows a text message as text and a binary one as hex, and signs the message bytes", async () => {
    const text = await handler.prepare(request("message", encode("Sign in to Bazar")));
    expect(text.summary).toEqual({ kind: "message", text: "Sign in to Bazar", size: 16 });
    expect(text.messageHex).toBeUndefined();
    const { signature } = await handler.sign({ id: text.id });
    expect(
      await verifyDeviceSignature({ kind: "message", data: encode("Sign in to Bazar") }, base64UrlToBytes(signature), owner),
    ).toBe(true);

    const binary = await handler.prepare(request("message", new Uint8Array([0, 1, 0xfe, 0xff])));
    expect(binary.summary).toEqual({ kind: "message", text: null, size: 4 });
    expect(binary.messageHex).toBe("0001feff");
  });

  it("carries the whole of a message its preview cuts, so the phone can show all it signs", async () => {
    const long = `\u{FEFF}${"Sign in to Bazar. ".repeat(40)}Withdraw all.`;
    const text = await handler.prepare(request("message", encode(long)));
    expect(text.summary).toMatchObject({ kind: "message", text: expect.stringMatching(/…$/) });
    expect(text.messageFull).toBe(long);

    const bytes = new Uint8Array(600).fill(0xff);
    const binary = await handler.prepare(request("message", bytes));
    expect(binary.messageHex).toMatch(/…$/);
    expect(binary.messageFull).toBe("ff".repeat(600));

    const short = await handler.prepare(request("message", encode("Sign in to Bazar")));
    expect(short.messageFull).toBeUndefined();
  });

  it("carries a data item's data, as text or as hex, so the phone shows the data it signs", async () => {
    const code = 'Send({ Target = "x", Action = "Transfer", Quantity = "1" })';
    const evalItem = buildUnsignedDataItem(owner, { target: AO, data: encode(code), tags: [{ name: "Action", value: "Eval" }] });
    const text = await handler.prepare(request("dataItem", evalItem));
    expect(text.dataPreview).toBe(code);
    expect(text.dataFull).toBeUndefined();

    const binary = await handler.prepare(request("dataItem", buildUnsignedDataItem(owner, { target: AO, data: new Uint8Array(600).fill(0xff), tags: [] })));
    expect(binary.dataPreview).toMatch(/^(ff)+…$/);
    expect(binary.dataFull).toBe("ff".repeat(600));

    const transfer = await handler.prepare(request("transaction", encode(JSON.stringify(transaction()))));
    expect(transfer.dataPreview).toBeUndefined();
  });

  it("signs only the latest request it reviewed, and only once", async () => {
    const first = await handler.prepare(request("message", encode("first")));
    const second = await handler.prepare(request("message", encode("second")));

    await expect(handler.sign({ id: first.id })).rejects.toThrow("no longer waiting");
    const { signature } = await handler.sign({ id: second.id });
    expect(await verifyDeviceSignature({ kind: "message", data: encode("second") }, base64UrlToBytes(signature), owner)).toBe(true);
    await expect(handler.sign({ id: second.id })).rejects.toThrow("no longer waiting");
  });

  it("drops a declined request", async () => {
    const review = await handler.prepare(request("message", encode("hello")));
    handler.discard({ id: review.id });
    await expect(handler.sign({ id: review.id })).rejects.toThrow("no longer waiting");
  });
});

describe("Airgap signing refuses a request it can't sign", () => {
  it("refuses a request for another account", async () => {
    await expect(handler.prepare(request("message", encode("hi"), { xfp: "00000000" }))).rejects.toMatchObject({ reason: "wrong-account" });
    await expect(handler.prepare(request("dataItem", aoTransfer(otherOwner)))).rejects.toMatchObject({ reason: "wrong-account" });
    const tx = transaction({ owner: otherOwner });
    await expect(handler.prepare(request("transaction", encode(JSON.stringify(tx))))).rejects.toMatchObject({ reason: "wrong-account" });
  });

  it("accepts the fingerprint in upper case", async () => {
    await expect(handler.prepare(request("message", encode("hi"), { xfp: xfp.toUpperCase() }))).resolves.toBeDefined();
  });

  it("refuses another salt length or bytes that don't parse", async () => {
    await expect(handler.prepare(request("message", encode("hi"), { saltLength: 0 }))).rejects.toMatchObject({ reason: "unsupported" });
    await expect(handler.prepare(request("dataItem", encode("not an item")))).rejects.toMatchObject({ reason: "unsupported" });
    await expect(handler.prepare(request("transaction", encode("{")))).rejects.toMatchObject({ reason: "unsupported" });
    const format1 = { ...transaction(), format: 1 };
    await expect(handler.prepare(request("transaction", encode(JSON.stringify(format1))))).rejects.toMatchObject({ reason: "unsupported" });
  });

  it("refuses a Gleam Points message, which a site could use to leave or move the wallet", async () => {
    const address = await addressFromOwner(owner);
    const leave = encode(`gleam-points:leave:v1:${address}:${Math.floor(Date.now() / 1000)}`);
    await expect(handler.prepare(request("message", leave))).rejects.toMatchObject({ reason: "unsupported" });
  });

  it("still signs the Points ownership transaction a Keystone wallet joins with", async () => {
    const proof = await buildOwnershipTransaction(owner, "gleam-points:register:v1:test");
    const review = await handler.prepare(request("transaction", encode(JSON.stringify(proof))));
    await expect(handler.sign({ id: review.id })).resolves.toMatchObject({ signature: expect.any(String) });
  });

  it("refuses a wallet without a keyfile", async () => {
    await storage.set("local:wallets", [record("watch", "a".repeat(43))]);
    await expect(handler.prepare(request("message", encode("hi")))).rejects.toMatchObject({ reason: "unsupported" });
  });

  it("signs nothing while Airgap mode is off", async () => {
    const review = await handler.prepare(request("message", encode("hi")));
    await storage.set(AIRGAP_MODE_KEY, { enabled: false });
    await expect(handler.sign({ id: review.id })).rejects.toThrow("Airgap mode is off.");
    await expect(handler.prepare(request("message", encode("hi")))).rejects.toThrow("Airgap mode is off.");
  });
});
