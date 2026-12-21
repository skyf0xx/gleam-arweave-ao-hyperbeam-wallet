import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from "vitest";
import { addressFromOwner, type JWKInterface } from "@gleam/core";
import { generateJWK } from "@gleam/core/signer";

/**
 * Drives real `window.arweaveWallet` calls through the injected provider,
 * the content-script relay and the background dispatcher, with every hop
 * JSON-serialized the way `postMessage`, extension messaging and
 * `chrome.storage` serialize in Chrome.
 */

type Handler = (message: { data: unknown; sender: unknown }) => unknown;

// sendMessage is only called by the content script (and the background's
// tab pushes); direct handler calls stand in for the approval window.
const CONTENT_SENDER = { url: `${location.origin}/`, frameId: 0, tab: { id: 1, url: `${location.origin}/` } };
const APPROVAL_SENDER = { url: "chrome-extension://test/approval.html", frameId: 0, tab: { id: 2 } };

const jsonClone = <T,>(value: T): T => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

const registeredHandlers = new Map<string, Handler>();
const onMessage = vi.fn((type: string, handler: Handler) => {
  registeredHandlers.set(type, handler);
  return () => registeredHandlers.delete(type);
});
const sendMessage = vi.fn(async (type: string, data: unknown) => {
  const handler = registeredHandlers.get(type);
  if (!handler) throw new Error(`No handler for "${type}".`);
  return jsonClone(await handler({ data: jsonClone(data), sender: CONTENT_SENDER }));
});

vi.mock("@webext-core/messaging", () => ({
  defineExtensionMessaging: () => ({ onMessage, sendMessage }),
}));

const store = new Map<string, unknown>();
const watchers = new Map<string, Set<(value: unknown) => void>>();
vi.mock("wxt/utils/storage", () => ({
  storage: {
    getItem: async (key: string) => (store.has(key) ? jsonClone(store.get(key)) : null),
    setItem: async (key: string, value: unknown) => {
      store.set(key, jsonClone(value));
      for (const cb of watchers.get(key) ?? []) cb(jsonClone(value));
    },
    removeItem: async (key: string) => {
      store.delete(key);
      for (const cb of watchers.get(key) ?? []) cb(null);
    },
    watch: (key: string, cb: (value: unknown) => void) => {
      const set = watchers.get(key) ?? new Set();
      set.add(cb);
      watchers.set(key, set);
      return () => watchers.get(key)?.delete(cb);
    },
  },
}));

const windowsCreate = vi.fn().mockResolvedValue({ id: 1 });
vi.mock("wxt/browser", () => ({
  browser: {
    windows: { create: windowsCreate, remove: vi.fn(), update: vi.fn(), onRemoved: { addListener: vi.fn() } },
    runtime: { getURL: (path: string) => `chrome-extension://test${path}`, onSuspend: { addListener: vi.fn() } },
    tabs: { query: vi.fn().mockResolvedValue([]) },
    alarms: { create: vi.fn(), get: vi.fn(async () => undefined), onAlarm: { addListener: vi.fn() } },
  },
}));

vi.mock("wxt/utils/define-background", () => ({
  defineBackground: (fn: () => void) => ({ main: fn }),
}));
vi.mock("wxt/utils/inject-script", () => ({ injectScript: vi.fn().mockResolvedValue(undefined) }));

interface Wallet {
  signMessage(data: unknown, options?: unknown): Promise<unknown>;
  signature(data: unknown, options?: unknown): Promise<unknown>;
  privateHash(data: unknown, options?: unknown): Promise<unknown>;
  verifyMessage(data: unknown, signature: unknown, publicKey?: unknown, options?: unknown): Promise<unknown>;
  encrypt(data: unknown, options?: unknown): Promise<unknown>;
  decrypt(data: unknown, options?: unknown): Promise<unknown>;
  signDataItem(dataItem: unknown, options?: unknown): Promise<unknown>;
  batchSignDataItem(dataItems: unknown, options?: unknown): Promise<unknown>;
  addToken(id: string, type?: unknown, gateway?: unknown): Promise<void>;
  isTokenAdded(id: string): Promise<unknown>;
  tokenBalance(id: string): Promise<unknown>;
  userTokens(options?: { fetchBalance?: boolean }): Promise<unknown>;
}

const WALLET_ID = "wallet-1";
let jwk: JWKInterface;
/** The address the wallet record carries; it must hash from `jwk.n`. */
let ADDRESS: string;
let wallet: Wallet;
let postMessageSpy: ReturnType<typeof vi.spyOn>;
let addListenerSpy: ReturnType<typeof vi.spyOn>;

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Resolves the one pending approval as the approval window would, once it opens. */
async function approveNext(): Promise<{ kind: string; preview: Record<string, unknown> }> {
  await vi.waitFor(() => expect(windowsCreate).toHaveBeenCalled());
  const pending = store.get("session:pendingApprovals") as Array<{
    request: { requestId: string; kind: string; preview: Record<string, unknown> };
  }>;
  const { request } = pending[0]!;
  await registeredHandlers.get("resolveApproval")!({ data: { requestId: request.requestId, approved: true }, sender: APPROVAL_SENDER });
  windowsCreate.mockClear();
  return request;
}

async function approved<T>(call: Promise<unknown>): Promise<{ result: T; request: Awaited<ReturnType<typeof approveNext>> }> {
  const request = await approveNext();
  return { result: (await call) as T, request };
}

/** A key session over the same stores the background's was built on. */
async function backgroundKeySession() {
  const [{ createKeySession }, { sessionKeyStore }, { WxtStoragePort }] = await Promise.all([
    import("@gleam/runtime/src/handlers/key-session.ts"),
    import("@/src/adapters/session-key-store"),
    import("@/src/adapters/storage"),
  ]);
  return createKeySession({ sessionKeys: sessionKeyStore, storage: new WxtStoragePort() });
}

beforeAll(async () => {
  jwk = await generateJWK();
  ADDRESS = await addressFromOwner(jwk.n);
});

beforeEach(async () => {
  vi.resetModules();
  registeredHandlers.clear();
  store.clear();
  watchers.clear();
  windowsCreate.mockClear();

  // jsdom delivers `postMessage` with `event.source === null`; real
  // browsers set it to the posting window, which both sides check.
  postMessageSpy = vi.spyOn(window, "postMessage").mockImplementation((message: unknown) => {
    const data = structuredClone(message);
    setTimeout(() => window.dispatchEvent(new MessageEvent("message", { data, source: window })), 0);
  });

  // The provider and the content script listen on the shared jsdom
  // window; each test removes its own so earlier bridges don't relay too.
  addListenerSpy = vi.spyOn(window, "addEventListener");

  await import("./index");
  const content = (await import("../content/index")).default;
  await content.main!({} as never);
  const { GleamProvider, createWindowMessageTransport } = await import("@gleam/provider");
  wallet = new GleamProvider(createWindowMessageTransport(), "0.0.0") as unknown as Wallet;

  store.set("local:wallets", [
    { id: WALLET_ID, address: ADDRESS, name: "Main", method: "jwk", publicKey: jwk.n, createdAt: 0, updatedAt: 0, encryptedKeyfile: null },
  ]);
  store.set("local:activeWalletId", WALLET_ID);
  store.set("local:grants", [
    { origin: location.origin, walletId: WALLET_ID, permissions: ["SIGNATURE", "ENCRYPT", "DECRYPT", "SIGN_TRANSACTION"], createdAt: 0, expiresAt: null, budget: null },
  ]);
  store.set("session:unlockedSession", {
    unlockedAt: Date.now(),
    lastActivityAt: Date.now(),
    autoLockTimeout: "never",
    unlockedWalletIds: [WALLET_ID],
  });
  const keySession = await backgroundKeySession();
  await keySession.cacheKey(WALLET_ID, jwk, ADDRESS);
});

afterEach(() => {
  for (const [type, listener] of addListenerSpy.mock.calls) {
    window.removeEventListener(type as string, listener as EventListener);
  }
  addListenerSpy.mockRestore();
  postMessageSpy.mockRestore();
});

describe("provider message methods, end to end", () => {
  const grantWith = (permissions: string[]) =>
    store.set("local:grants", [
      { origin: location.origin, walletId: WALLET_ID, permissions, createdAt: 0, expiresAt: null, budget: null },
    ]);

  it("signMessage returns a Uint8Array that verifyMessage accepts with the active key by default", async () => {
    const message = new TextEncoder().encode("hello gleam");

    const { result: signature, request } = await approved<Uint8Array>(
      wallet.signMessage(message.buffer, { hashAlgorithm: "SHA-256" }),
    );

    expect(request.kind).toBe("signMessage");
    expect(request.preview.decodedData).toBe("hello gleam");
    expect(ArrayBuffer.isView(signature)).toBe(true);
    expect(signature.byteLength).toBe(512);

    grantWith(["SIGNATURE", "ACCESS_PUBLIC_KEY"]);
    await expect(wallet.verifyMessage(message, signature)).resolves.toBe(true);
    await expect(wallet.verifyMessage(message, toBase64Url(signature), jwk.n)).resolves.toBe(true);
    await expect(wallet.verifyMessage(new TextEncoder().encode("tampered"), signature)).resolves.toBe(false);
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("verifyMessage honours the hashAlgorithm option", async () => {
    const message = new TextEncoder().encode("sha-512 message");
    const { result: signature } = await approved<Uint8Array>(
      wallet.signMessage(message, { hashAlgorithm: "SHA-512" }),
    );

    grantWith(["SIGNATURE", "ACCESS_PUBLIC_KEY"]);
    await expect(wallet.verifyMessage(message, signature, undefined, { hashAlgorithm: "SHA-512" })).resolves.toBe(true);
    await expect(wallet.verifyMessage(message, signature)).resolves.toBe(false);
  });

  it("verifyMessage checks against the active key only with ACCESS_PUBLIC_KEY", async () => {
    const message = new TextEncoder().encode("whose signature");
    const { result: signature } = await approved<Uint8Array>(wallet.signMessage(message));
    grantWith(["SIGNATURE"]);

    await expect(wallet.verifyMessage(message, signature)).rejects.toThrow(/ACCESS_PUBLIC_KEY/);
    await expect(wallet.verifyMessage(message, signature, null)).rejects.toThrow(/ACCESS_PUBLIC_KEY/);
    await expect(wallet.verifyMessage(message, signature, jwk.n)).resolves.toBe(true);
  });

  it("signature is still defined but refused, without opening a window", async () => {
    expect(typeof wallet.signature).toBe("function");
    await expect(wallet.signature(new Uint8Array([1, 2, 3]), { name: "RSA-PSS", saltLength: 32 })).rejects.toThrow(
      "signature is not supported. Use signMessage or signDataItem instead.",
    );
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("privateHash is still defined but refused, without opening a window", async () => {
    expect(typeof wallet.privateHash).toBe("function");
    await expect(wallet.privateHash(new Uint8Array([1, 2, 3]), { hashAlgorithm: "SHA-512" })).rejects.toThrow(
      "privateHash is not supported. Use encrypt/decrypt instead.",
    );
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("encrypt takes a string and RSA-OAEP params, and decrypt returns the plaintext bytes", async () => {
    const { result: ciphertext, request } = await approved<Uint8Array>(
      wallet.encrypt("top secret", { name: "RSA-OAEP" }),
    );
    expect(request.kind).toBe("encrypt");
    expect(ArrayBuffer.isView(ciphertext)).toBe(true);
    expect(ciphertext.byteLength).toBe(512);

    const { result: plaintext } = await approved<Uint8Array>(wallet.decrypt(ciphertext, { name: "RSA-OAEP" }));
    expect(ArrayBuffer.isView(plaintext)).toBe(true);
    expect(new TextDecoder().decode(plaintext)).toBe("top secret");
  });

  it("refuses AES params for encrypt and decrypt, without opening a window", async () => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    await expect(wallet.encrypt(new TextEncoder().encode("aes"), { name: "AES-GCM", iv })).rejects.toThrow(
      /encrypt: AES-GCM is not supported/,
    );
    await expect(wallet.decrypt(new Uint8Array([1]), { name: "AES-CBC", iv })).rejects.toThrow(
      /decrypt: AES-CBC is not supported/,
    );
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("encrypt and decrypt hand WebCrypto no label key, after every JSON hop, as Chrome requires", async () => {
    // Emulates Chrome: a present `label` that isn't a BufferSource throws,
    // even when it is `undefined`.
    const chromeLabelCheck = (params: unknown) => {
      if (params && typeof params === "object" && "label" in params) {
        const { label } = params as { label: unknown };
        if (!(ArrayBuffer.isView(label) || Object.prototype.toString.call(label) === "[object ArrayBuffer]")) {
          throw new TypeError("RsaOaepParams: label: Not a BufferSource");
        }
      }
    };
    const realEncrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    const realDecrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    const encryptSpy = vi.spyOn(crypto.subtle, "encrypt").mockImplementation(async (params, key, data) => {
      chromeLabelCheck(params);
      return realEncrypt(params, key, data);
    });
    const decryptSpy = vi.spyOn(crypto.subtle, "decrypt").mockImplementation(async (params, key, data) => {
      chromeLabelCheck(params);
      return realDecrypt(params, key, data);
    });

    try {
      const { result: ciphertext } = await approved<Uint8Array>(wallet.encrypt("secret", { name: "RSA-OAEP" }));
      const { result: plaintext } = await approved<Uint8Array>(
        wallet.decrypt(ciphertext, { name: "RSA-OAEP", label: null }),
      );
      expect(new TextDecoder().decode(plaintext)).toBe("secret");
      expect(encryptSpy.mock.calls[0]![0]).toStrictEqual({ name: "RSA-OAEP" });
      expect(decryptSpy.mock.calls[0]![0]).toStrictEqual({ name: "RSA-OAEP" });

      const label = new TextEncoder().encode("ctx");
      const { result: labelled } = await approved<Uint8Array>(wallet.encrypt("secret", { name: "RSA-OAEP", label }));
      const { result: unlabelled } = await approved<Uint8Array>(wallet.decrypt(labelled, { name: "RSA-OAEP", label }));
      expect(new TextDecoder().decode(unlabelled)).toBe("secret");
    } finally {
      encryptSpy.mockRestore();
      decryptSpy.mockRestore();
    }
  });

  it("rejects a stray label clearly, without opening a window", async () => {
    await expect(wallet.encrypt("data", { name: "RSA-OAEP", label: {} })).rejects.toThrow(
      /encrypt: RSA-OAEP label must be an ArrayBuffer or Uint8Array/,
    );
    await expect(wallet.decrypt(new Uint8Array([1]), { name: "RSA-OAEP", label: 5 })).rejects.toThrow(
      /decrypt: RSA-OAEP label must be an ArrayBuffer or Uint8Array/,
    );
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("rejects the deprecated encrypt options clearly, without opening a window", async () => {
    await expect(wallet.encrypt("data", { algorithm: "RSA-OAEP", hash: "SHA-256" })).rejects.toThrow(
      /deprecated \{ algorithm, hash, salt \}/,
    );
    await expect(wallet.decrypt(new Uint8Array([1]))).rejects.toThrow(/requires an algorithm/);
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("rejects an unsupported hashAlgorithm and a non-binary message", async () => {
    await expect(wallet.signMessage(new Uint8Array([1]), { hashAlgorithm: "MD5" })).rejects.toThrow(
      /does not support hashAlgorithm "MD5"/,
    );
    await expect(wallet.signMessage("plain text")).rejects.toThrow(/"data" must be an ArrayBuffer or Uint8Array/);
    expect(windowsCreate).not.toHaveBeenCalled();
  });
});

describe("provider data item methods, end to end", () => {
  const PROCESS_ID = "vh-NTHVvlKZqRxc8LyyTNok65yQ55a_PJ1zWLb9G2JI";
  const isArrayBuffer = (value: unknown) => Object.prototype.toString.call(value) === "[object ArrayBuffer]";
  /** ANS-104: 2-byte signature type, 512-byte signature, then the 512-byte owner. */
  const ownerOf = (raw: ArrayBuffer) => toBase64Url(new Uint8Array(raw).slice(514, 1026));
  const endsWith = (raw: ArrayBuffer, text: string) =>
    new TextDecoder().decode(new Uint8Array(raw).slice(-new TextEncoder().encode(text).byteLength)) === text;

  it("signDataItem takes aoconnect's item shape and resolves to the raw signed ArrayBuffer", async () => {
    const { result, request } = await approved<ArrayBuffer>(
      wallet.signDataItem({ data: "1 + 1", tags: [{ name: "Action", value: "Eval" }], target: PROCESS_ID }),
    );

    expect(request.kind).toBe("signDataItem");
    expect(request.preview.decodedData).toBe("1 + 1");
    expect(request.preview.tags).toEqual([{ name: "Action", value: "Eval" }]);
    expect(isArrayBuffer(result)).toBe(true);
    expect(Array.from(new Uint8Array(result).slice(0, 2))).toEqual([1, 0]);
    expect(ownerOf(result)).toBe(jwk.n);
    expect(endsWith(result, "1 + 1")).toBe(true);
  });

  it("signDataItem signs binary data as given", async () => {
    const { result } = await approved<ArrayBuffer>(wallet.signDataItem({ data: new Uint8Array([0xff, 0x00, 0x7f]) }));
    expect(Array.from(new Uint8Array(result).slice(-3))).toEqual([0xff, 0x00, 0x7f]);
  });

  it("batchSignDataItem resolves to one ArrayBuffer per item, in order", async () => {
    const { result } = await approved<ArrayBuffer[]>(
      wallet.batchSignDataItem([{ data: "first" }, { data: "second", target: PROCESS_ID }]),
    );
    expect(result).toHaveLength(2);
    expect(result.every(isArrayBuffer)).toBe(true);
    expect(endsWith(result[0]!, "first")).toBe(true);
    expect(endsWith(result[1]!, "second")).toBe(true);
  });

  it("rejects a malformed item clearly, without opening a window", async () => {
    await expect(wallet.signDataItem({ data: "x", target: "not-an-address" })).rejects.toThrow(/Arweave address/);
    await expect(wallet.signDataItem({ tags: [] })).rejects.toThrow(/needs data/);
    await expect(wallet.batchSignDataItem([])).rejects.toThrow(/non-empty array/);
    expect(windowsCreate).not.toHaveBeenCalled();
  });
});

describe("provider token list methods, end to end", () => {
  const PROCESS_ID = "t".repeat(43);
  const AO_PROCESS_ID = "0syT13r0s0tgPmIed95bJnuSqaD29HQNN8D3ElLSrsc";
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    store.set("local:grants", [
      { origin: location.origin, walletId: WALLET_ID, permissions: ["ACCESS_ADDRESS", "ACCESS_TOKENS"], createdAt: 0, expiresAt: null, budget: null },
    ]);
    // HyperBEAM answers the balance; the gateway answers the spawn tags.
    globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/graphql")) {
        // Only PROCESS_ID was spawned as a token.
        const asksForToken = String(init?.body ?? "").includes(PROCESS_ID);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              transactions: {
                edges: !asksForToken ? [] : [
                  {
                    node: {
                      id: PROCESS_ID,
                      tags: [
                        { name: "Ticker", value: "TKN" },
                        { name: "Name", value: "Token" },
                        { name: "Denomination", value: "6" },
                      ],
                    },
                  },
                ],
              },
            },
          }),
        };
      }
      return new Response(JSON.stringify("1000000"));
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("addToken asks for approval with the resolved token, then isTokenAdded sees it", async () => {
    await expect(wallet.isTokenAdded(PROCESS_ID)).resolves.toBe(false);

    const { result, request } = await approved<undefined>(wallet.addToken(PROCESS_ID, "asset"));

    expect(result).toBeUndefined();
    expect(request.kind).toBe("addToken");
    expect(request.preview).toEqual({ kind: "addToken", processId: PROCESS_ID, ticker: "TKN", name: "Token", address: ADDRESS });
    expect(store.get(`local:watchedProcessIds:${ADDRESS}`)).toEqual([PROCESS_ID]);
    await expect(wallet.isTokenAdded(PROCESS_ID)).resolves.toBe(true);
  });

  it("addToken resolves without a window when the token is already listed", async () => {
    store.set(`local:watchedProcessIds:${ADDRESS}`, [PROCESS_ID]);
    await expect(wallet.addToken(PROCESS_ID)).resolves.toBeUndefined();
    await expect(wallet.addToken(AO_PROCESS_ID)).resolves.toBeUndefined();
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("addToken refuses the user's own address as it refuses any id that isn't a token", async () => {
    store.set("local:grants", [
      { origin: location.origin, walletId: WALLET_ID, permissions: ["ACCESS_ARWEAVE_CONFIG"], createdAt: 0, expiresAt: null, budget: null },
    ]);
    const refusal = (id: string) => wallet.addToken(id).then(
      () => "resolved",
      (error: Error) => error.message,
    );

    const own = await refusal(ADDRESS);
    expect(own).toBe(await refusal("u".repeat(43)));
    expect(own).not.toMatch(/your wallet address/);
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("addToken stores nothing when the user rejects", async () => {
    const call = wallet.addToken(PROCESS_ID);
    await vi.waitFor(() => expect(windowsCreate).toHaveBeenCalled());
    const pending = store.get("session:pendingApprovals") as Array<{ request: { requestId: string } }>;
    await registeredHandlers.get("resolveApproval")!({
      data: { requestId: pending[0]!.request.requestId, approved: false },
      sender: APPROVAL_SENDER,
    });

    await expect(call).rejects.toThrow(/rejected/);
    expect(store.get(`local:watchedProcessIds:${ADDRESS}`)).toBeUndefined();
  });

  it("rejects an id that isn't a process id, without opening a window", async () => {
    await expect(wallet.addToken("not-a-process")).rejects.toThrow(/AO process id/);
    await expect(wallet.isTokenAdded("")).rejects.toThrow(/AO process id/);
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("tokenBalance resolves to the balance string for one process", async () => {
    await expect(wallet.tokenBalance(PROCESS_ID)).resolves.toBe("1000000");
    expect(vi.mocked(globalThis.fetch)).toHaveBeenCalledWith(
      expect.stringContaining(`/${PROCESS_ID}~process@1.0/compute/balances/${ADDRESS}`),
      { signal: expect.any(AbortSignal) },
    );
  });

  it("keeps balances from a site granted ACCESS_TOKENS without ACCESS_ADDRESS", async () => {
    store.set("local:grants", [
      { origin: location.origin, walletId: WALLET_ID, permissions: ["ACCESS_TOKENS"], createdAt: 0, expiresAt: null, budget: null },
    ]);
    await expect(wallet.tokenBalance(PROCESS_ID)).rejects.toThrow(/ACCESS_ADDRESS/);
    await expect(wallet.userTokens({ fetchBalance: true })).rejects.toThrow(/ACCESS_ADDRESS/);
    await expect(wallet.userTokens()).resolves.toBeInstanceOf(Array);
  });

  it("tokenBalance rejects an id that isn't a process id, without a network call", async () => {
    await expect(wallet.tokenBalance("../x")).rejects.toThrow(/AO process id/);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("userTokens lists watched tokens in Wander's shape, with balances only on request", async () => {
    store.set(`local:watchedProcessIds:${ADDRESS}`, [PROCESS_ID]);

    const plain = (await wallet.userTokens()) as Array<Record<string, unknown>>;
    expect(plain.find((token) => token.processId === PROCESS_ID)).toEqual({
      processId: PROCESS_ID,
      Name: "Token",
      Ticker: "TKN",
      Denomination: 6,
    });

    const withBalances = (await wallet.userTokens({ fetchBalance: true })) as Array<Record<string, unknown>>;
    expect(withBalances.find((token) => token.processId === PROCESS_ID)?.balance).toBe("1000000");
    expect(windowsCreate).not.toHaveBeenCalled();
  });

  it("tokenBalance and userTokens need ACCESS_TOKENS", async () => {
    store.set("local:grants", [
      { origin: location.origin, walletId: WALLET_ID, permissions: ["ACCESS_ADDRESS"], createdAt: 0, expiresAt: null, budget: null },
    ]);
    await expect(wallet.tokenBalance(PROCESS_ID)).rejects.toThrow(/ACCESS_TOKENS/);
    await expect(wallet.userTokens()).rejects.toThrow(/ACCESS_TOKENS/);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("addToken and isTokenAdded need only a connection", async () => {
    store.set("local:grants", [
      { origin: location.origin, walletId: WALLET_ID, permissions: ["ACCESS_ADDRESS"], createdAt: 0, expiresAt: null, budget: null },
    ]);
    await expect(wallet.isTokenAdded(PROCESS_ID)).resolves.toBe(false);

    const { request } = await approved(wallet.addToken(PROCESS_ID));
    expect(request.kind).toBe("addToken");

    store.delete("local:grants");
    await expect(wallet.addToken(PROCESS_ID)).rejects.toThrow(/not connected/);
    await expect(wallet.isTokenAdded(PROCESS_ID)).rejects.toThrow(/not connected/);
  });
});
