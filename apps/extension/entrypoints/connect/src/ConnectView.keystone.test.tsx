import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ArweaveCryptoAccount } from "@keystonehq/bc-ur-registry-arweave";
import type { RuntimePort } from "@gleam/core";
import type { QrScannerProps } from "@gleam/keystone";
import { ConnectView } from "./ConnectView";

afterEach(cleanup);

// Decoding the account and deriving its address can take over a second on a
// busy CI runner, past Testing Library's default wait.
const WAIT = { timeout: 5_000 };

const modulus = Buffer.from(Array.from({ length: 512 }, (_, i) => (i * 5 + 1) % 256));
const accountUr = new ArweaveCryptoAccount(Buffer.from("0a1b2c3d", "hex"), modulus, "Keystone").toUR();

function FakeScanner(props: QrScannerProps) {
  return <button onClick={() => props.onComplete(accountUr)}>fake-scan</button>;
}

async function connectWith(send: RuntimePort["send"], onClose = vi.fn()) {
  render(<ConnectView runtime={{ send, onMessage: vi.fn(() => () => {}) }} Scanner={FakeScanner} onClose={onClose} />);
  fireEvent.click(screen.getByText("fake-scan"));
  fireEvent.click(await screen.findByRole("button", { name: "Connect" }, WAIT));
}

describe("ConnectView", () => {
  it("says the tab can close once the Keystone is connected", async () => {
    const onClose = vi.fn();
    await connectWith(vi.fn().mockResolvedValue({ id: "w1" }) as never, onClose);
    await screen.findByText("Keystone connected. You can close this tab.", {}, WAIT);
    fireEvent.click(screen.getByRole("button", { name: "Close tab" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("tells the user to unlock Gleam when the background refuses", async () => {
    await connectWith(vi.fn().mockRejectedValue(new Error("Unlock Gleam before adding a hardware wallet.")) as never);
    expect((await screen.findByRole("alert", {}, WAIT)).textContent).toMatch(/unlock it/);
  });
});

describe("ConnectView for an air-gapped wallet", () => {
  it("titles the page, adds the wallet and says the tab can close", async () => {
    const send = vi.fn().mockResolvedValue({ id: "w1" });
    render(<ConnectView runtime={{ send, onMessage: vi.fn(() => () => {}) }} Scanner={FakeScanner} onClose={vi.fn()} airgap />);
    expect(screen.getByRole("heading", { name: "Add air-gapped wallet" })).toBeTruthy();
    fireEvent.click(screen.getByText("fake-scan"));
    fireEvent.click(await screen.findByRole("button", { name: "Add wallet" }, WAIT));
    await screen.findByText("Air-gapped wallet connected. You can close this tab.", {}, WAIT);
  });

  it("shows the background's locked message as it is, without the Keystone's Connect button", async () => {
    const send = vi.fn().mockRejectedValue(new Error("Unlock Gleam before adding a wallet."));
    render(<ConnectView runtime={{ send, onMessage: vi.fn(() => () => {}) }} Scanner={FakeScanner} onClose={vi.fn()} airgap />);
    fireEvent.click(screen.getByText("fake-scan"));
    fireEvent.click(await screen.findByRole("button", { name: "Add wallet" }, WAIT));
    expect((await screen.findByRole("alert", {}, WAIT)).textContent).toBe("Unlock Gleam before adding a wallet.");
  });
});
