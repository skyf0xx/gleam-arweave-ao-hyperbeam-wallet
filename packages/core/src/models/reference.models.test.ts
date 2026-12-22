import { describe, expect, it } from "vitest";
import { referenceCollectible } from "./reference";

const ID = "R".repeat(43);

describe("referenceCollectible", () => {
  it("names a reference by the host that serves it", () => {
    expect(referenceCollectible({ id: ID, offsetName: "393451572864k.arweave.net" })).toEqual({
      id: ID,
      name: "393451572864k.arweave.net",
      ticker: "",
      reference: { host: "393451572864k.arweave.net" },
    });
  });

  it("names a reference with no host by its id", () => {
    expect(referenceCollectible({ id: ID })).toEqual({ id: ID, name: ID, ticker: "", reference: {} });
  });
});
