import { describe, expect, it } from "vitest";
import { mnemonicToSeed } from "../mnemonic";
import { walletSecret } from "./wallet-secret";
import { STANDARD_SEED_VECTORS, toHex } from "./vectors";

describe("walletSecret", () => {
  it.each(STANDARD_SEED_VECTORS.map((vector) => [vector.group, vector.number, vector]))(
    "derives M for %s wallet %i",
    async (_group, _number, vector) => {
      const seed = await mnemonicToSeed(vector.seedPhrase.split(" "), vector.passphrase);
      expect(toHex(await walletSecret(seed, vector.number))).toBe(vector.walletSecret);
    },
  );
});
