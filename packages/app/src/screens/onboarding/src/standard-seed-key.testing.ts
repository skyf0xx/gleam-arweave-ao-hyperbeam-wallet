import type { DeriveStandardSeedKey } from "./standard-seed-key";

/** What the stand-in derives from any phrase. */
export const DERIVED_JWK = {
  kty: "RSA",
  e: "AQAB",
  n: "w".repeat(683),
  d: "d".repeat(10),
  p: "p".repeat(10),
  q: "q".repeat(10),
  dp: "d".repeat(10),
  dq: "d".repeat(10),
  qi: "q".repeat(10),
};

/** Stands in for the Web Worker, which jsdom lacks: `vi.mock("./standard-seed-key", () => import("./standard-seed-key.testing"))`. */
export const deriveStandardSeedKey: DeriveStandardSeedKey = async () => DERIVED_JWK;
