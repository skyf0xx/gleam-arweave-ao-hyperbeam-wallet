import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import type { RuntimePort } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform as render } from "../../../app-platform/testing";
import { OnboardingView } from "./OnboardingView";

vi.mock("./standard-seed-key", () => import("./standard-seed-key.testing"));

afterEach(cleanup);

const PASSWORD = "correct horse battery staple";
const WALLET = { id: "w1", name: "Opal", address: "ADDR1" };

function runtimeFor(airgap: boolean) {
  const send = vi.fn(async (message: { type: string }) => {
    switch (message.type) {
      case "getAirgapMode":
        return { enabled: airgap };
      case "importWallet":
        return WALLET;
      case "getSecurityPhrase":
        return { icon: "star", word: "opal" };
      default:
        return undefined;
    }
  });
  return { runtime: { send, onMessage: () => () => {} } as unknown as RuntimePort, send };
}

// The phone shell: Keystone over the camera and a cloud account to restore from.
const phone = () => fakeAppPlatform({ capabilities: { airgapMode: true, cloudBackup: "google", hardwareWallets: { ledger: false, keystone: true } } });

const NETWORK_OPTIONS = ["Restore from Google", "Watch an address", "Hardware wallet"];

describe("OnboardingView in Airgap mode", () => {
  it.each([
    ["first run", "first-run", "I already have a wallet"],
    ["adding a wallet", "add-wallet", null],
  ] as const)("offers only the ways in that work offline when %s", async (_name, mode, open) => {
    render(<OnboardingView runtime={runtimeFor(true).runtime} onComplete={vi.fn()} mode={mode} />, phone());
    if (open) fireEvent.click(await screen.findByRole("button", { name: open }));
    expect(await screen.findByText("Import a wallet")).toBeTruthy();
    for (const option of NETWORK_OPTIONS) expect(screen.queryByText(option)).toBeNull();
  });

  it("offers them all with the mode off", async () => {
    render(<OnboardingView runtime={runtimeFor(false).runtime} onComplete={vi.fn()} />, phone());
    fireEvent.click(await screen.findByRole("button", { name: "I already have a wallet" }));
    for (const option of NETWORK_OPTIONS) expect(await screen.findByText(option)).toBeTruthy();
  });

  it("finishes a new wallet without the Points claim", async () => {
    const { runtime, send } = runtimeFor(true);
    const onComplete = vi.fn();
    render(<OnboardingView runtime={runtime} onComplete={onComplete} claim="open" />, phone());
    fireEvent.click(await screen.findByRole("button", { name: "Create a wallet" }));
    fireEvent.change(screen.getByPlaceholderText("At least 12 characters"), { target: { value: PASSWORD } });
    fireEvent.change(screen.getByPlaceholderText("Re-enter your password"), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Your wallet is ready");
    fireEvent.change(screen.getByLabelText("Backup options"), { target: { value: "later" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to wallet" }));

    await vi.waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    const types = send.mock.calls.map(([message]) => message.type);
    expect(types).not.toContain("setPointsClaimPending");
    expect(types).not.toContain("joinPoints");
  });
});
