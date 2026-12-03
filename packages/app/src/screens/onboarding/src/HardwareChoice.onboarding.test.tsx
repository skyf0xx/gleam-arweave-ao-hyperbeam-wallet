import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { HardwareChoice } from "./HardwareChoice";

afterEach(cleanup);

const rowTexts = () => screen.getAllByRole("button").map((button) => button.textContent ?? "");

describe("HardwareChoice", () => {
  it("lists every device the shell reaches, the phone last", () => {
    const onConnect = vi.fn();
    renderWithPlatform(
      <HardwareChoice onBack={vi.fn()} onConnect={onConnect} />,
      fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: true, keystone: true } } }),
    );
    expect(rowTexts().slice(1)).toEqual([
      expect.stringMatching(/^Ledger/),
      expect.stringMatching(/^Keystone/),
      "Air-gapped phoneA phone running Gleam in Airgap mode",
    ]);
    screen.getByRole("button", { name: "Air-gapped phone" }).click();
    expect(onConnect).toHaveBeenCalledWith("airgap");
  });

  it("pairs a phone wherever Keystone is, and only there", () => {
    renderWithPlatform(
      <HardwareChoice onBack={vi.fn()} onConnect={vi.fn()} />,
      fakeAppPlatform({ capabilities: { hardwareWallets: { ledger: true, keystone: false } } }),
    );
    expect(screen.queryByRole("button", { name: "Air-gapped phone" })).toBeNull();
  });
});
