import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, within } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { AddWalletStart } from "./AddWalletStart";
import { ExistingWallet } from "./ExistingWallet";

afterEach(cleanup);

const handlers = {
  onImport: vi.fn(),
  onImportPhrase: vi.fn(),
  onConnectKeystone: vi.fn(), onConnectLedger: vi.fn(), onConnectAirgap: vi.fn(),
  onWatch: vi.fn(),
};

const screens = {
  ExistingWallet: ({ airgapped }: { airgapped?: boolean }) => <ExistingWallet onBack={vi.fn()} airgapped={airgapped} {...handlers} />,
  AddWalletStart: ({ airgapped }: { airgapped?: boolean }) => (
    <AddWalletStart onBack={vi.fn()} onCreate={vi.fn()} airgapped={airgapped} {...handlers} />
  ),
};

describe.each(Object.entries(screens))("%s hardware wallets", (_name, Screen) => {
  it("lists both devices when the platform supports both", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: true, keystone: true } } }));
    expect(screen.getByRole("button", { name: "Ledger" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keystone" })).toBeTruthy();
  });

  it("lists only Ledger when only Ledger is supported", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform({ capabilities: { hardwareWallets: { keystone: false } } }));
    expect(screen.getByRole("button", { name: "Ledger" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keystone" })).toBeNull();
  });

  it("lists only Keystone when only Keystone is supported", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: false } } }));
    expect(screen.getByRole("button", { name: "Keystone" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ledger" })).toBeNull();
  });

  it("drops the whole section when neither is supported", () => {
    renderWithPlatform(
      <Screen />,
      fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: false, keystone: false } } }),
    );
    expect(screen.queryByRole("region", { name: "Use hardware" })).toBeNull();
    expect(screen.queryByText("Use hardware")).toBeNull();
    expect(screen.getByRole("button", { name: /Keyfile/ })).toBeTruthy();
  });
});

describe.each(Object.entries(screens))("%s air-gapped wallet", (_name, Screen) => {
  it("offers an air-gapped wallet beside Keystone, as hardware that signs", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: true, keystone: true } } }));
    const section = screen.getByRole("region", { name: "Use hardware" });
    const row = within(section).getByRole("button", { name: "Air-gapped wallet" });
    expect(row.textContent).toContain("Scan the QR code on your air-gapped wallet");
    row.click();
    expect(handlers.onConnectAirgap).toHaveBeenCalled();
  });

  it("is left out where Keystone pairing isn't available", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform({ capabilities: { hardwareWallets: { keystone: false } } }));
    expect(screen.queryByRole("button", { name: "Air-gapped wallet" })).toBeNull();
  });
});

describe.each(Object.entries(screens))("%s recovery phrase", (_name, Screen) => {
  it("offers the recovery phrase ahead of the keyfile", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform());
    const buttons = screen.getAllByRole("button").map((button) => button.textContent ?? "");
    const phrase = buttons.findIndex((text) => text.includes("Recovery phrase"));
    const keyfile = buttons.findIndex((text) => text.includes("Keyfile"));
    expect(phrase).toBeGreaterThanOrEqual(0);
    expect(phrase).toBeLessThan(keyfile);
    screen.getAllByRole("button")[phrase]!.click();
    expect(handlers.onImportPhrase).toHaveBeenCalled();
  });
});

describe.each(Object.entries(screens))("%s grouping", (_name, Screen) => {
  it("groups the options by where the key ends up", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: true, keystone: true } } }));
    const rowsIn = (name: string) =>
      within(screen.getByRole("region", { name })).getAllByRole("button").map((button) => button.textContent ?? "");
    expect(rowsIn("Import a key")).toEqual([expect.stringMatching(/Recovery phrase/), expect.stringMatching(/Keyfile/)]);
    expect(rowsIn("Use hardware")).toEqual([
      expect.stringMatching(/Ledger/),
      expect.stringMatching(/Keystone/),
      expect.stringMatching(/Air-gapped wallet/),
    ]);
  });

  it("puts Watch an address last, under no heading", () => {
    renderWithPlatform(<Screen />, fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: true, keystone: true } } }));
    const buttons = screen.getAllByRole("button");
    const watch = buttons.at(-1)!;
    expect(watch.textContent).toMatch(/Watch an address/);
    expect(watch.closest("section")).toBeNull();
    watch.click();
    expect(handlers.onWatch).toHaveBeenCalled();
  });

  it("offers only key imports in Airgap mode", () => {
    renderWithPlatform(<Screen airgapped />, fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: true, keystone: true } } }));
    expect(screen.queryByRole("region", { name: "Use hardware" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Watch an address/ })).toBeNull();
    expect(screen.getByRole("region", { name: "Import a key" })).toBeTruthy();
  });
});
