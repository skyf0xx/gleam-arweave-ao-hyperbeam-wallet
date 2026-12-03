import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { AddWalletStart } from "./AddWalletStart";
import { ExistingWallet } from "./ExistingWallet";

afterEach(cleanup);

const handlers = {
  onChooseImport: vi.fn(),
  onChooseHardware: vi.fn(),
  onConnect: vi.fn(),
  onWatch: vi.fn(),
};

beforeEach(() => vi.clearAllMocks());

const screens = {
  ExistingWallet: ({ airgapped }: { airgapped?: boolean }) => <ExistingWallet onBack={vi.fn()} airgapped={airgapped} {...handlers} />,
  AddWalletStart: ({ airgapped }: { airgapped?: boolean }) => (
    <AddWalletStart onBack={vi.fn()} onCreate={vi.fn()} airgapped={airgapped} {...handlers} />
  ),
};

const devices = (ledger: boolean, keystone: boolean) => fakeAppPlatform({ capabilities: { hardwareWallets: { ledger, keystone } } });
const rowTexts = () => screen.getAllByRole("button").map((button) => button.textContent ?? "");

describe.each(Object.entries(screens))("%s hardware wallets", (_name, Screen) => {
  it("groups every device under one row whose hint names them all", () => {
    renderWithPlatform(<Screen />, devices(true, true));
    const row = screen.getByRole("button", { name: "Hardware wallet" });
    expect(row.textContent).toContain("Ledger, Keystone or an air-gapped phone");
    expect(screen.queryByRole("button", { name: "Ledger" })).toBeNull();
    row.click();
    expect(handlers.onChooseHardware).toHaveBeenCalled();
  });

  it("names only Keystone and the phone where there's no Ledger", () => {
    renderWithPlatform(<Screen />, devices(false, true));
    expect(screen.getByRole("button", { name: "Hardware wallet" }).textContent).toContain("Keystone or an air-gapped phone");
  });

  it("offers a lone device directly, with no screen of its own", () => {
    renderWithPlatform(<Screen />, devices(true, false));
    expect(screen.queryByRole("button", { name: "Hardware wallet" })).toBeNull();
    screen.getByRole("button", { name: "Ledger" }).click();
    expect(handlers.onConnect).toHaveBeenCalledWith("ledger");
  });

  it("drops the row when the shell reaches no device", () => {
    renderWithPlatform(<Screen />, devices(false, false));
    expect(screen.queryByRole("button", { name: "Hardware wallet" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Ledger" })).toBeNull();
  });
});

describe.each(Object.entries(screens))("%s list", (_name, Screen) => {
  it("opens the import screen from one row that names both ways", () => {
    renderWithPlatform(<Screen />, devices(true, true));
    const row = screen.getByRole("button", { name: "Import a wallet" });
    expect(row.textContent).toContain("Recovery phrase or keyfile");
    row.click();
    expect(handlers.onChooseImport).toHaveBeenCalled();
  });

  it("lists import, hardware and watch in that order, under no headings", () => {
    renderWithPlatform(<Screen />, devices(true, true));
    expect(rowTexts().slice(-3)).toEqual([
      expect.stringMatching(/^Import a wallet/),
      expect.stringMatching(/^Hardware wallet/),
      expect.stringMatching(/^Watch an address/),
    ]);
    expect(screen.queryByRole("region")).toBeNull();
    screen.getByRole("button", { name: "Watch an address" }).click();
    expect(handlers.onWatch).toHaveBeenCalled();
  });

  it("offers only key imports in Airgap mode", () => {
    renderWithPlatform(<Screen airgapped />, devices(true, true));
    expect(screen.getByRole("button", { name: "Import a wallet" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hardware wallet" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Watch an address" })).toBeNull();
  });
});
