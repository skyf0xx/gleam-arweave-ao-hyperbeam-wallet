import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SigningApprovalPreview, WalletSummary } from "@gleam/core";
import { clientForGateway } from "@gleam/core/src/arweave/client.ts";
import { readDataItemFields, verifyDataItemSignature } from "@gleam/core/src/arweave/data-item.ts";
import type { CallerContext } from "@gleam/messaging/src/caller.ts";
import { GleamProvider } from "@gleam/provider/src/provider.ts";
import type { ProviderTransport } from "@gleam/provider/src/transport.ts";
import { createRuntime } from "@gleam/runtime/src/create-runtime.ts";
import { createInMemoryPlatform } from "@gleam/runtime/testing/index.ts";

/** The page's provider against the real runtime, over the JSON the extension's messages carry. */
const ORIGIN = "https://files.example";
const EXTENSION: CallerContext = { tier: "extension" };
const PAGE: CallerContext = { tier: "contentScript", origin: ORIGIN, tabId: 1 };
const FILE = Uint8Array.from({ length: 3_000_000 }, (_, index) => index % 251);
const TAGS = [{ name: "Content-Type", value: "video/mp4" }];

let sent: string[];
let provider: GleamProvider;
let wallet: WalletSummary;
let platform: ReturnType<typeof createInMemoryPlatform>;
let runtime: ReturnType<typeof createRuntime>;

beforeEach(async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("b".repeat(64))));
  platform = createInMemoryPlatform();
  runtime = createRuntime(platform);
  wallet = (await runtime.dispatch("createWallet", { name: "Main", password: "correct horse" }, EXTENSION)) as WalletSummary;
  await platform.storage.set("local:grants", [
    { origin: ORIGIN, walletId: wallet.id, permissions: ["ACCESS_ADDRESS", "SIGN_TRANSACTION"], createdAt: Date.now(), expiresAt: null, budget: null },
  ]);
  sent = [];
  const transport: ProviderTransport = {
    async request(method, params) {
      const json = JSON.stringify(params);
      sent.push(json);
      const result = await runtime.dispatch("providerCall", { method, params: JSON.parse(json) as unknown }, PAGE);
      return JSON.parse(JSON.stringify(result)) as unknown;
    },
    onEvent: () => () => {},
    requestSiteMode: () => {},
    onSiteMode: () => () => {},
    reportOtherWallet: () => {},
  };
  provider = new GleamProvider(transport, "0.0.0");
});

afterEach(() => vi.unstubAllGlobals());

/** Approves the next request and returns what its window showed. */
async function approveNext(): Promise<SigningApprovalPreview> {
  const requestId = await vi.waitFor(() => {
    const pending = platform.storage.entries.get("session:pendingApprovals") as Array<{ request: { requestId: string } }> | undefined;
    if (!pending?.length) throw new Error("no request yet");
    return pending[0]!.request.requestId;
  });
  const { preview } = (await runtime.dispatch("getApproval", { requestId }, EXTENSION)) as { preview: SigningApprovalPreview };
  await runtime.dispatch("resolveApproval", { requestId, approved: true }, EXTENSION);
  return preview;
}

async function expectSignedItem(raw: unknown, data: Uint8Array): Promise<void> {
  const item = new Uint8Array(raw as ArrayBuffer);
  expect(Buffer.from(readDataItemFields(item).data).equals(Buffer.from(data))).toBe(true);
  expect(await verifyDataItemSignature(item, item.slice(2, 514), wallet.publicKey)).toBe(true);
}

describe("signing files too large to send to the wallet", () => {
  it("signDataItem returns the whole signed item, having sent only its hash", async () => {
    const signing = provider.signDataItem({ data: FILE, tags: TAGS });
    const preview = await approveNext();
    expect(preview.items).toEqual([
      expect.objectContaining({ dataTooLarge: true, dataSize: FILE.byteLength, decodedData: null, payloadHash: null, tags: TAGS }),
    ]);
    await expectSignedItem(await signing, FILE);
    expect(sent[0]!.length).toBeLessThan(1000);
  });

  it("batchSignDataItem signs many small files that together are too large", async () => {
    const files = Array.from({ length: 30 }, (_, index) => new Uint8Array(100_000).fill(index));
    const signing = provider.batchSignDataItem(files.map((data) => ({ data, tags: TAGS })));
    await approveNext();
    const signed = (await signing) as unknown[];
    expect(signed).toHaveLength(files.length);
    for (const [index, raw] of signed.entries()) await expectSignedItem(raw, files[index]!);
  });

  it("sign returns a signature arweave-js verifies over the page's transaction", async () => {
    const client = clientForGateway("https://arweave.net");
    const tx = await client.createTransaction({ data: FILE, reward: "5000", last_tx: "b".repeat(64) });
    tx.addTag("Bundle-Format", "binary");

    const signing = provider.sign(tx);
    const preview = await approveNext();
    expect(preview).toMatchObject({ dataTooLarge: true, dataSize: FILE.byteLength, fee: "5000", recipient: null });
    tx.setSignature((await signing) as Parameters<typeof tx.setSignature>[0]);
    await expect(client.transactions.verify(tx)).resolves.toBe(true);
    expect(tx.data.byteLength).toBe(FILE.byteLength);
    expect(sent[0]!.length).toBeLessThan(1000);
  });

  it("still sends and shows a small file", async () => {
    const signing = provider.signDataItem({ data: "hello", tags: TAGS });
    const preview = await approveNext();
    expect(preview.items![0]).toMatchObject({ decodedData: "hello" });
    await expectSignedItem(await signing, new TextEncoder().encode("hello"));
  });

  it("sends a large item in full when it names a target, and the wallet refuses it", async () => {
    await expect(provider.signDataItem({ data: FILE, target: "a".repeat(43) })).rejects.toThrow(/too large to hold/);
    expect(platform.storage.entries.get("session:pendingApprovals") ?? []).toEqual([]);
  });

  it("refuses a hardware wallet before any window opens", async () => {
    const wallets = platform.storage.entries.get("local:wallets") as object[];
    await platform.storage.set("local:wallets", wallets.map((entry) => ({ ...entry, method: "keystone", encryptedKeyfile: null, device: { kind: "keystone", xfp: "0a1b2c3d", deviceName: null } })));
    await expect(provider.signDataItem({ data: FILE })).rejects.toThrow("This file is too large for a hardware wallet to sign.");
    expect(platform.storage.entries.get("session:pendingApprovals") ?? []).toEqual([]);
  });
});
