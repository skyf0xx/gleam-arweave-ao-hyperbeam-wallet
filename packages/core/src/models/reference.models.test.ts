import { describe, expect, it } from "vitest";
import { referenceCollectible } from "./reference";

const ID = "R".repeat(43);

describe("referenceCollectible", () => {
  it("names a reference by the host that serves it", () => {
    expect(referenceCollectible({ id: ID, offsetName: "393451572864k.arweave.net", target: "T".repeat(43), updates: [] })).toEqual({
      id: ID,
      name: "393451572864k.arweave.net",
      ticker: "",
      reference: { host: "393451572864k.arweave.net" },
    });
  });

  it("names a reference with no host by its id", () => {
    expect(referenceCollectible({ id: ID, updates: [] })).toEqual({ id: ID, name: ID, ticker: "", reference: {} });
  });
});
