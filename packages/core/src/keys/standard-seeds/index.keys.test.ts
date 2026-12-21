import { describe, expect, it } from "vitest";
import { addressFromOwner } from "../address";
import { deriveStandardSeedWallet } from ".";
import { STANDARD_SEED_VECTORS, toHex } from "./vectors";

const valid = STANDARD_SEED_VECTORS.filter((vector) => vector.keyfile);
const invalid = STANDARD_SEED_VECTORS.filter((vector) => vector.invalid);

describe("deriveStandardSeedWallet", () => {
  it.each(valid.map((vector) => [vector.group, vector.number, vector]))(
    "derives the keyfile of %s wallet %i",
    async (_group, number, vector) => {
      const jwk = await deriveStandardSeedWallet(vector.seedPhrase.split(" "), vector.passphrase, number);

      const keyfile = JSON.stringify(jwk);
      expect(keyfile).toBe(JSON.stringify(vector.keyfile));
      expect(toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(keyfile))))).toBe(vector.keyfileSha256);
      expect(jwk.n).toBe(vector.owner);
      expect(await addressFromOwner(jwk.n)).toBe(vector.address);
    },
    60_000,
  );

  it.each(invalid.map((vector) => [vector.group, vector.number, vector]))(
    "refuses %s wallet %i",
    async (_group, number, vector) => {
      await expect(deriveStandardSeedWallet(vector.seedPhrase.split(" "), vector.passphrase, number)).rejects.toThrow(
        `Wallet ${number} is invalid under Permaweb Standard Seeds v1.0: ${vector.invalid}.`,
      );
    },
    60_000,
  );

  it("refuses a phrase with a bad checksum", async () => {
    const words = "test test test test test test test test test test test test".split(" ");
    await expect(deriveStandardSeedWallet(words, "", 0)).rejects.toThrow("That isn't a valid recovery phrase.");
  });

  it.each([-1, 2 ** 31, 1.5, Number.NaN])("refuses wallet number %d", async (number) => {
    const words = "test test test test test test test test test test test junk".split(" ");
    await expect(deriveStandardSeedWallet(words, "", number)).rejects.toThrow("The wallet number must be");
  });
});
