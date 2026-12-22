import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const JWK = { kty: "RSA", n: "n", e: "AQAB" };
vi.mock("@gleam/core/src/keys/standard-seeds/index.ts", () => ({
  MAX_STANDARD_SEED_WALLET: 0x7fffffff,
  InvalidStandardSeedWalletError: class InvalidStandardSeedWalletError extends Error {
    constructor(walletNumber: number, reason: string) {
      super(`Wallet ${walletNumber} ${reason}`);
    }
  },
  deriveStandardSeedWallet: vi.fn(async () => JWK),
}));

const WORDS = "legal winner thank year wave sausage worth useful legal winner thank yellow".split(" ");
const REQUEST = { words: WORDS, passphrase: "", walletNumber: 3 };
const postMessage = vi.spyOn(self, "postMessage").mockImplementation(() => {});
const { isStandardSeedRequest } = await import("./standard-seed-key.worker");
const { deriveStandardSeedWallet } = await import("@gleam/core/src/keys/standard-seeds/index.ts");

const send = async (data: unknown, origin = "") => {
  self.onmessage!(new MessageEvent("message", { data, origin }));
  await new Promise((resolve) => setTimeout(resolve, 0));
};

beforeEach(() => {
  postMessage.mockClear();
  vi.mocked(deriveStandardSeedWallet).mockClear();
});
afterAll(() => postMessage.mockRestore());

describe("standard-seed-key worker", () => {
  it("takes phrase words, a passphrase and a wallet number in range", () => {
    expect(isStandardSeedRequest(REQUEST)).toBe(true);
    expect(isStandardSeedRequest({ ...REQUEST, passphrase: "TREZOR", walletNumber: 0x7fffffff })).toBe(true);
    expect(isStandardSeedRequest({ ...REQUEST, walletNumber: -1 })).toBe(false);
    expect(isStandardSeedRequest({ ...REQUEST, walletNumber: 2 ** 31 })).toBe(false);
    expect(isStandardSeedRequest({ ...REQUEST, walletNumber: 1.5 })).toBe(false);
    expect(isStandardSeedRequest({ ...REQUEST, passphrase: undefined })).toBe(false);
    expect(isStandardSeedRequest({ ...REQUEST, words: WORDS.slice(1) })).toBe(false);
    expect(isStandardSeedRequest(WORDS)).toBe(false);
    expect(isStandardSeedRequest(null)).toBe(false);
  });

  it("ignores a message from any other origin", async () => {
    await send(REQUEST, "https://evil.example");
    expect(postMessage).not.toHaveBeenCalled();
  });

  it("refuses malformed input without deriving", async () => {
    await send({ ...REQUEST, walletNumber: "3" });
    expect(postMessage).toHaveBeenCalledWith({ ok: false, error: "That isn't a recovery phrase and wallet number." });
    expect(deriveStandardSeedWallet).not.toHaveBeenCalled();
  });

  it("derives the requested wallet", async () => {
    await send(REQUEST);
    await vi.waitFor(() => expect(postMessage).toHaveBeenCalledWith({ ok: true, jwk: JWK }));
    expect(deriveStandardSeedWallet).toHaveBeenCalledWith(WORDS, "", 3);
  });

  it("passes on a refusal", async () => {
    vi.mocked(deriveStandardSeedWallet).mockRejectedValueOnce(new Error("Wallet 3 is invalid"));
    await send(REQUEST);
    await vi.waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith({ ok: false, error: "Wallet 3 is invalid", invalidWallet: false }),
    );
  });

  it("flags a phrase with no key at the wallet number", async () => {
    const { InvalidStandardSeedWalletError } = await import("@gleam/core/src/keys/standard-seeds/index.ts");
    vi.mocked(deriveStandardSeedWallet).mockRejectedValueOnce(new InvalidStandardSeedWalletError(0, "has no key"));
    await send({ ...REQUEST, walletNumber: 0 });
    await vi.waitFor(() =>
      expect(postMessage).toHaveBeenCalledWith({ ok: false, error: "Wallet 0 has no key", invalidWallet: true }),
    );
  });
});
