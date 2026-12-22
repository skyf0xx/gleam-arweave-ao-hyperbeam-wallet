import { describe, expect, it } from "vitest";
import { isHardwareWalletMethod, isKeylessWalletMethod, isValidWallet, isValidWalletSource, vaultHasPassword } from "./wallet";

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

  it("reads a record with or without a source, and drops one with a bad or misplaced source", () => {
    expect(isValidWallet(record)).toBe(true);
    expect(isValidWallet({ ...record, source: { scheme: "classic", account: 0 } })).toBe(true);
    expect(isValidWallet({ ...record, source: { scheme: "classic" } })).toBe(false);
    expect(
      isValidWallet({ ...record, method: "watch", encryptedKeyfile: null, source: { scheme: "classic", account: 0 } }),
    ).toBe(false);
  });
});
