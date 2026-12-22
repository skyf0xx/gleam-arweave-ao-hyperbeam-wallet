import { describe, expect, it } from "vitest";
import { startingPoint } from "./starting-point";
import { STANDARD_SEED_VECTORS } from "./vectors";

const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g)!, (pair) => parseInt(pair, 16));

describe("startingPoint", () => {
  it.each(STANDARD_SEED_VECTORS.map((vector) => [vector.group, vector.number, vector]))(
    "derives both starting points for %s wallet %i",
    async (_group, _number, vector) => {
      const secret = fromHex(vector.walletSecret);
      expect((await startingPoint(secret, 0)).toString(16)).toBe(vector.startingPoints[0]);
      expect((await startingPoint(secret, 1)).toString(16)).toBe(vector.startingPoints[1]);
    },
  );

  it("sets the top two bits", async () => {
    const start = await startingPoint(new Uint8Array(32), 0);
    expect(start >= 3n << 2046n && start < 1n << 2048n).toBe(true);
  });
});
