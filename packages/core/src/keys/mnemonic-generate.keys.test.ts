import { afterEach, describe, expect, it, vi } from "vitest";
import * as scure from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { BIP39_ENGLISH } from "./bip39-wordlist";
import { checkMnemonic } from "./mnemonic";
import { entropyToMnemonic, generateMnemonic } from "./mnemonic-generate";

afterEach(() => vi.restoreAllMocks());

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));

describe("entropyToMnemonic", () => {
  // The 256-bit vectors of the BIP-39 reference implementation (trezor/python-mnemonic).
  it.each([
    ["00".repeat(32), `${"abandon ".repeat(23)}art`],
    ["7f".repeat(32), "legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth useful legal winner thank year wave sausage worth title"],
    ["80".repeat(32), "letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic avoid letter advice cage absurd amount doctor acoustic bless"],
    ["ff".repeat(32), `${"zoo ".repeat(23)}vote`],
  ])("matches the published vector for %s", async (hex, phrase) => {
    expect((await entropyToMnemonic(bytes(hex))).join(" ")).toBe(phrase);
  });

  it("matches @scure/bip39 on random entropy", async () => {
    expect(BIP39_ENGLISH).toEqual(wordlist);
    for (let round = 0; round < 3000; round++) {
      const entropy = crypto.getRandomValues(new Uint8Array(32));
      expect((await entropyToMnemonic(entropy)).join(" ")).toBe(scure.entropyToMnemonic(entropy, wordlist));
    }
  });

  it("gives a different phrase when any one of the 256 bits changes", async () => {
    const phrases = new Set([(await entropyToMnemonic(new Uint8Array(32))).join(" ")]);
    for (let bit = 0; bit < 256; bit++) {
      const entropy = new Uint8Array(32);
      entropy[bit >> 3] = 1 << (bit & 7);
      phrases.add((await entropyToMnemonic(entropy)).join(" "));
    }
    expect(phrases.size).toBe(257);
  });

  it.each([0, 16, 31, 33])("refuses %i bytes", async (length) => {
    await expect(entropyToMnemonic(new Uint8Array(length))).rejects.toThrow("32 bytes");
  });
});

describe("generateMnemonic", () => {
  it("draws 32 bytes from crypto.getRandomValues once, uses them all and wipes them", async () => {
    let drawn: Uint8Array | undefined;
    const random = vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
      drawn = array as unknown as Uint8Array;
      drawn.fill(0x80);
      return array;
    });
    const words = await generateMnemonic();
    expect(random).toHaveBeenCalledTimes(1);
    expect(drawn).toHaveLength(32);
    expect(words).toEqual(await entropyToMnemonic(bytes("80".repeat(32))));
    expect(drawn!.every((byte) => byte === 0)).toBe(true);
  });

  it("fails when the platform has no randomness to give", async () => {
    vi.spyOn(crypto, "getRandomValues").mockImplementation(() => {
      throw new Error("no entropy");
    });
    await expect(generateMnemonic()).rejects.toThrow("no entropy");
  });

  it("creates phrases that import accepts", async () => {
    const words = await generateMnemonic();
    expect(words).toHaveLength(24);
    expect(await checkMnemonic(words)).toEqual({ valid: true });
  });

  /*
   * Catches gross faults only. A generator seeded with 32 bits would
   * most likely repeat within this many phrases, and lost bits would leave
   * words unused in some position. A pass says nothing about whether the
   * platform's random generator is sound.
   */
  it("repeats no phrase and uses every word in every position over 200,000 phrases", async () => {
    const seen = new Set<string>();
    const used = Array.from({ length: 24 }, () => new Set<string>());
    for (let round = 0; round < 200_000; round++) {
      const words = await generateMnemonic();
      seen.add(words.join(" "));
      words.forEach((word, position) => used[position]!.add(word));
    }
    expect(seen.size).toBe(200_000);
    expect(used.map((words) => words.size)).toEqual(Array(24).fill(2048));
  }, 120_000);
});
