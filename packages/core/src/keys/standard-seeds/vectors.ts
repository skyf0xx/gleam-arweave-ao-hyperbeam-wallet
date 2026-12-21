import { readFileSync } from "node:fs";

/**
 * Permaweb Standard Seeds v1.0 test vectors, as published beside the spec
 * with SHA-256 878065fd50077baa64a8bdc51ba38aa48b0bccc3406a438cc677723f6e701520.
 */
export interface StandardSeedVector {
  group: string;
  seedPhrase: string;
  passphrase: string;
  number: number;
  walletSecret: string;
  startingPoints: [string, string];
  owner?: string;
  address?: string;
  keyfileSha256?: string;
  keyfile?: Record<string, string>;
  invalid?: string;
}

type VectorFile = Record<string, { seedPhrase: string; passphrase: string; wallets: Omit<StandardSeedVector, "group" | "seedPhrase" | "passphrase">[] }>;

const file = JSON.parse(readFileSync(new URL("./vectors.json", import.meta.url), "utf8")) as VectorFile;

export const STANDARD_SEED_VECTORS: StandardSeedVector[] = Object.entries(file).flatMap(([group, entry]) =>
  entry.wallets.map((wallet) => ({ group, seedPhrase: entry.seedPhrase, passphrase: entry.passphrase, ...wallet })),
);

export const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
