import { describe, expect, it } from "vitest";
import type { TokenBalance } from "@gleam/core";
import { createTokenPreview } from "./token-preview";

const ADDRESS = "W".repeat(43);
const TOKEN = "T".repeat(43);

const cachedRow: TokenBalance = {
  address: ADDRESS,
  processId: TOKEN,
  ticker: "TKN",
  denomination: 6,
  name: "Token",
  quantity: "0",
  source: "watched",
};

describe("createTokenPreview", () => {
  it("scales an approval by the decimals read fresh for the review", async () => {
    const { resolveTokenPreview } = createTokenPreview({
      previewWatchedToken: async () => cachedRow,
      reviewTokenDecimals: async () => 12,
      tokenTransport: async () => "mu",
      getNetworkSettings: async () => {
        throw new Error("unused");
      },
    });
    expect((await resolveTokenPreview(ADDRESS, TOKEN)).tokenDenomination).toBe(12);
  });
});
