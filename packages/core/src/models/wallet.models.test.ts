import { describe, expect, it } from "vitest";
import { isHardwareWalletMethod, isKeylessWalletMethod, isValidHardwareDevice, isValidWallet, isValidWalletSource, standardSeedOf, vaultHasPassword } from "./wallet";

describe("wallet methods", () => {
  it("treats only keystone and ledger as hardware", () => {
    expect(isHardwareWalletMethod("keystone")).toBe(true);
    expect(isHardwareWalletMethod("ledger")).toBe(true);
    expect(isHardwareWalletMethod("jwk")).toBe(false);
    expect(isHardwareWalletMethod("watch")).toBe(false);
  });

  it("treats hardware and watch wallets as keyless", () => {
    expect(isKeylessWalletMethod("watch")).toBe(true);
    expect(isKeylessWalletMethod("ledger")).toBe(true);
    expect(isKeylessWalletMethod("jwk")).toBe(false);
  });

  it("a vault has a password only when it holds a keyfile wallet", () => {
    expect(vaultHasPassword([])).toBe(false);
    expect(vaultHasPassword([{ method: "keystone" }, { method: "ledger" }])).toBe(false);
    expect(vaultHasPassword([{ method: "watch" }, { method: "ledger" }])).toBe(false);
    expect(vaultHasPassword([{ method: "watch" }, { method: "jwk" }])).toBe(true);
    expect(vaultHasPassword([{ method: "keystone" }, { method: "jwk" }])).toBe(true);
  });
});

describe("wallet source", () => {
  const record = {
    id: "w1",
    address: "addr",
    name: "Main",
    method: "jwk",
    publicKey: "n",
    createdAt: 1,
    updatedAt: 1,
    encryptedKeyfile: {},
    backupConfirmedAt: null,
  };

  it("takes a scheme with a wallet number from 0 to 2^31 - 1", () => {
    expect(isValidWalletSource({ scheme: "classic", account: 0 })).toBe(true);
    expect(isValidWalletSource({ scheme: "standard-seeds", account: 0x7fffffff })).toBe(true);
    expect(isValidWalletSource({ scheme: "standard-seeds", account: 2 ** 31 })).toBe(false);
    expect(isValidWalletSource({ scheme: "standard-seeds", account: -1 })).toBe(false);
    expect(isValidWalletSource({ scheme: "standard-seeds", account: "0" })).toBe(false);
    expect(isValidWalletSource({ scheme: "classic", account: 1 })).toBe(false);
    expect(isValidWalletSource({ scheme: "other", account: 0 })).toBe(false);
    expect(isValidWalletSource(null)).toBe(false);
  });

  it("takes a seed address on Standard Seeds only", () => {
    const seed = "Qm3xV8cNb2KdLp5TrYh7ZsJ4GwF9AeU1oRnM6iBtR7v";
    expect(isValidWalletSource({ scheme: "standard-seeds", account: 4, seed })).toBe(true);
    expect(isValidWalletSource({ scheme: "standard-seeds", account: 4, seed: "short" })).toBe(false);
    expect(isValidWalletSource({ scheme: "standard-seeds", account: 4, seed: 7 })).toBe(false);
    expect(isValidWalletSource({ scheme: "classic", account: 0, seed })).toBe(false);
  });

  it("names a Standard Seeds wallet's phrase by its wallet number 0", () => {
    const seed = "Qm3xV8cNb2KdLp5TrYh7ZsJ4GwF9AeU1oRnM6iBtR7v";
    const own = "weY8k2mPq9Lr4TnZx7BvC3Hd5JsA1GfE6uWoRyN0uFk";
    expect(standardSeedOf({ address: own, source: { scheme: "standard-seeds", account: 3, seed } })).toBe(seed);
    // Wallet number 0 stored before `seed` existed is its own phrase's.
    expect(standardSeedOf({ address: own, source: { scheme: "standard-seeds", account: 0 } })).toBe(own);
    expect(standardSeedOf({ address: own, source: { scheme: "standard-seeds", account: 3 } })).toBeUndefined();
    expect(standardSeedOf({ address: own, source: { scheme: "classic", account: 0 } })).toBeUndefined();
    expect(standardSeedOf({ address: own })).toBeUndefined();
  });

  it("reads a record with or without a source, and drops one with a bad or misplaced source", () => {
    expect(isValidWallet(record)).toBe(true);
    expect(isValidWallet({ ...record, source: { scheme: "classic", account: 0 } })).toBe(true);
    expect(isValidWallet({ ...record, source: { scheme: "classic" } })).toBe(false);
    expect(
      isValidWallet({ ...record, method: "watch", encryptedKeyfile: null, source: { scheme: "classic", account: 0 } }),
    ).toBe(false);
  });
});

describe("isValidHardwareDevice: Ledger mode", () => {
  it("accepts no mode, standard and legacy, and refuses any other", () => {
    expect(isValidHardwareDevice({ kind: "ledger" })).toBe(true);
    expect(isValidHardwareDevice({ kind: "ledger", mode: "standard" })).toBe(true);
    expect(isValidHardwareDevice({ kind: "ledger", mode: "legacy" })).toBe(true);
    expect(isValidHardwareDevice({ kind: "ledger", mode: "other" })).toBe(false);
    expect(isValidHardwareDevice({ kind: "ledger", mode: 1 })).toBe(false);
  });
});
