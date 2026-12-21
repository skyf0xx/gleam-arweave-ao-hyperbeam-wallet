import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildUnsignedDataItem,
  createSignedDataItem,
  verifyDataItemSignature,
} from "@gleam/core/src/arweave/data-item.ts";
import {
  applyTransactionSignature,
  buildUnsignedTransaction,
  signTransactionWithSigner,
} from "@gleam/core/src/arweave/transaction.ts";
import { clientForGateway } from "@gleam/core/src/arweave/client.ts";
import {
  encrypt,
  type JWKInterface,
} from "@gleam/core";
import { KeyringLockedError, signerFromKeyStore, generateJWK } from "@gleam/core/signer";
import { KEYRING_PORT_NAME } from "@gleam/messaging/src/keyring-protocol.ts";
import { FakeOffscreen, IDENTITY } from "./offscreen-keyring.testing";
import {
  isKeyringSender,
  OffscreenKeyring,
  type KeyringPortSender,
} from "./offscreen-keyring";

const bytes = (text: string) => new TextEncoder().encode(text) as Uint8Array<ArrayBuffer>;

let jwk: JWKInterface;

beforeAll(async () => {
  jwk = await generateJWK();
}, 60_000);

describe("OffscreenKeyring", () => {
  let host: FakeOffscreen;
  let keyring: OffscreenKeyring;

  beforeEach(() => {
    host = new FakeOffscreen();
    keyring = new OffscreenKeyring(host, { requestMs: 1_000, connectMs: 200 });
    host.keyring = keyring;
  });

  it("signs a transaction arweave-js verifies, through the document", async () => {
    await keyring.importKey("wallet-a", jwk);
    const signer = signerFromKeyStore(keyring, "wallet-a", { address: "address-a", owner: jwk.n });
    const unsigned = await buildUnsignedTransaction("https://arweave.net", jwk.n, {
      target: "vh-NTHVvlKZqRxc8LyyTNok65yQ55a_PJ1zWLb9G2JI",
      quantity: "1000",
      reward: "5000",
      last_tx: "b".repeat(64),
    });

    const { transaction } = await applyTransactionSignature(unsigned, await signTransactionWithSigner(unsigned, signer), jwk.n);

    const arweave = clientForGateway("https://arweave.net");
    await expect(arweave.transactions.verify(arweave.transactions.fromRaw(transaction))).resolves.toBe(true);
  });

  it("signs an ANS-104 data item that verifies, through the document", async () => {
    await keyring.importKey("wallet-a", jwk);
    const signer = signerFromKeyStore(keyring, "wallet-a", { address: "address-a", owner: jwk.n });
    const fields = { data: bytes("ao message"), target: "", anchor: "", tags: [{ name: "Action", value: "Transfer" }] };

    const { raw } = await createSignedDataItem(signer, fields);

    await expect(verifyDataItemSignature(buildUnsignedDataItem(jwk.n, fields), raw.subarray(2, 514), jwk.n)).resolves.toBe(true);
  });

  it("decrypts with a label, through the document", async () => {
    await keyring.importKey("wallet-a", jwk);
    const label = bytes("ctx");
    const ciphertext = new Uint8Array(await encrypt(jwk.n, bytes("secret"), { name: "RSA-OAEP", label: label.buffer }));

    const plaintext = await keyring.decrypt("wallet-a", ciphertext, label);

    expect(new TextDecoder().decode(plaintext)).toBe("secret");
  });

  it("creates the document once for concurrent imports", async () => {
    await Promise.all([keyring.importKey("wallet-a", jwk), keyring.importKey("wallet-b", jwk)]);

    expect(host.creates).toBe(1);
    expect(await keyring.has(["wallet-a", "wallet-b"])).toEqual(["wallet-a", "wallet-b"]);
  });

  it("carries on when another create already made the document", async () => {
    const create = host.createDocument.bind(host);
    await create();
    vi.spyOn(host, "hasDocument").mockResolvedValueOnce(false);

    await keyring.importKey("wallet-a", jwk);

    expect(await keyring.has(["wallet-a"])).toEqual(["wallet-a"]);
  });

  it("never creates the document just to read, sign or clear", async () => {
    expect(await keyring.has(["wallet-a"])).toEqual([]);
    await expect(keyring.sign("wallet-a", { hash: "SHA-256", saltLength: 32 }, bytes("x"))).rejects.toBeInstanceOf(
      KeyringLockedError,
    );
    await keyring.remove("wallet-a");
    await keyring.clear();

    expect(host.creates).toBe(0);
  });

  describe("file URLs", () => {
    const served = new Map<string, Blob>();
    beforeEach(() => {
      served.clear();
      vi.spyOn(URL, "createObjectURL").mockImplementation((blob) => {
        const url = `blob:chrome-extension://gleam-id/${served.size + 1}`;
        served.set(url, blob as Blob);
        return url;
      });
      vi.spyOn(URL, "revokeObjectURL").mockImplementation((url) => void served.delete(url));
    });
    afterEach(() => vi.restoreAllMocks());

    it("serves a file from the document, creating it if needed, and revokes the URL", async () => {
      const url = await keyring.fileUrl(bytes('{"kty":"RSA"}'), "application/json");

      expect(host.creates).toBe(1);
      expect(await served.get(url)!.text()).toBe('{"kty":"RSA"}');
      await keyring.revokeFileUrl(url);
      expect(served.has(url)).toBe(false);
    });

    it("closes a document it opened only for the file once the URL is revoked", async () => {
      const url = await keyring.fileUrl(bytes('{"kty":"RSA"}'), "application/json");

      await keyring.revokeFileUrl(url);

      expect(host.document).toBeNull();
    });

    it("keeps the document open until the last file URL it opened for is revoked", async () => {
      const first = await keyring.fileUrl(bytes("a"), "application/json");
      const second = await keyring.fileUrl(bytes("b"), "application/json");

      await keyring.revokeFileUrl(first);
      expect(host.document).not.toBeNull();
      await keyring.revokeFileUrl(second);
      expect(host.document).toBeNull();
    });

    it("keeps the document open when keys are imported while a file is served", async () => {
      const url = await keyring.fileUrl(bytes("a"), "application/json");
      await keyring.importKey("wallet-a", jwk);

      await keyring.revokeFileUrl(url);

      expect(await keyring.has(["wallet-a"])).toEqual(["wallet-a"]);
    });

    it("keeps an unlocked wallet's document open after a file is served", async () => {
      await keyring.importKey("wallet-a", jwk);
      const url = await keyring.fileUrl(bytes("a"), "application/json");

      await keyring.revokeFileUrl(url);

      expect(await keyring.has(["wallet-a"])).toEqual(["wallet-a"]);
    });

    it("never creates the document just to revoke", async () => {
      await keyring.revokeFileUrl("blob:chrome-extension://gleam-id/1");
      expect(host.creates).toBe(0);
    });
  });

  it("closes the document on clear", async () => {
    await keyring.importKey("wallet-a", jwk);

    await keyring.clear();

    expect(host.document).toBeNull();
    expect(await keyring.has(["wallet-a"])).toEqual([]);
  });

  it("reads a document that vanished (closed by Chrome, crashed) as locked", async () => {
    await keyring.importKey("wallet-a", jwk);
    await host.closeDocument();

    expect(await keyring.has(["wallet-a"])).toEqual([]);
    await expect(keyring.sign("wallet-a", { hash: "SHA-256", saltLength: 32 }, bytes("x"))).rejects.toBeInstanceOf(
      KeyringLockedError,
    );
  });

  it("reports a wallet the document has no key for as locked", async () => {
    await keyring.importKey("wallet-a", jwk);

    await expect(keyring.sign("wallet-b", { hash: "SHA-256", saltLength: 32 }, bytes("x"))).rejects.toBeInstanceOf(
      KeyringLockedError,
    );
  });

  it("refuses a rogue context that connects with the keyring's port name, and never sends it an import", async () => {
    const rogue = host.open(KEYRING_PORT_NAME, { id: "gleam-id", url: "chrome-extension://gleam-id/approval.html", tab: { id: 3 } });

    await keyring.importKey("wallet-a", jwk);
    await keyring.has(["wallet-a"]);

    expect(rogue.isOpen()).toBe(false);
    expect(rogue.posted).toEqual([]);
  });

  it("waits for the keyring to connect after creating the document", async () => {
    await keyring.importKey("wallet-a", jwk);

    expect(await keyring.has(["wallet-a"])).toEqual(["wallet-a"]);
  });

  it("fails a request when the keyring never connects", async () => {
    host.connectKeyring = false;

    await expect(keyring.importKey("wallet-a", jwk)).rejects.toThrow("didn't connect");
  });

  it("fails a request in flight when the port drops, as locked", async () => {
    await keyring.importKey("wallet-a", jwk);
    const signing = keyring.sign("wallet-a", { hash: "SHA-256", saltLength: 32 }, bytes("x"));
    host.document!.ports.forEach((close) => close());

    await expect(signing).rejects.toBeInstanceOf(KeyringLockedError);
  });

  it("serves the keyring again after the service worker restarts", async () => {
    await keyring.importKey("wallet-a", jwk);
    const restarted = new OffscreenKeyring(host, { requestMs: 1_000, connectMs: 500 });
    host.keyring = restarted;

    host.document!.receivers.forEach((port) => port.disconnect());

    await vi.waitFor(async () => expect(await restarted.has(["wallet-a"])).toEqual(["wallet-a"]));
  });

  it("uses the new document's port after the document is recreated", async () => {
    await keyring.importKey("wallet-a", jwk);
    await keyring.clear();

    await keyring.importKey("wallet-b", jwk);

    expect(host.creates).toBe(2);
    expect(await keyring.has(["wallet-a", "wallet-b"])).toEqual(["wallet-b"]);
  });
});

describe("isKeyringSender", () => {
  it("accepts the keyring document", () => {
    expect(isKeyringSender({ id: "gleam-id", url: IDENTITY.keyringUrl, documentId: "doc-1" }, IDENTITY, ["doc-1"])).toBe(true);
    expect(isKeyringSender({ id: "gleam-id", url: IDENTITY.keyringUrl }, IDENTITY, [])).toBe(true);
  });

  it.each<[string, KeyringPortSender | undefined]>([
    ["no sender", undefined],
    ["a content script", { id: "gleam-id", url: "https://evil.example/", tab: { id: 4 } }],
    ["a tab showing the keyring page", { id: "gleam-id", url: IDENTITY.keyringUrl, tab: { id: 4 } }],
    ["the popup", { id: "gleam-id", url: "chrome-extension://gleam-id/popup.html" }],
    ["the side panel", { id: "gleam-id", url: "chrome-extension://gleam-id/sidepanel.html" }],
    ["another extension", { id: "other-id", url: IDENTITY.keyringUrl }],
    ["a keyring URL in a document that isn't the offscreen one", { id: "gleam-id", url: IDENTITY.keyringUrl, documentId: "doc-9" }],
  ])("refuses %s", (_, sender) => {
    expect(isKeyringSender(sender, IDENTITY, ["doc-1"])).toBe(false);
  });
});
