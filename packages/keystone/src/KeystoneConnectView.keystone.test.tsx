import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ArweaveCryptoAccount } from "@keystonehq/bc-ur-registry-arweave";
import { addressFromOwner, type RuntimePort } from "@gleam/core";
import type { QrScannerProps } from "./QrScanner";
import { KeystoneConnectView, type KeystoneConnectViewProps } from "./KeystoneConnectView";

afterEach(cleanup);

const modulus = Buffer.from(Array.from({ length: 512 }, (_, i) => (i * 5 + 1) % 256));
const accountUr = new ArweaveCryptoAccount(Buffer.from("0a1b2c3d", "hex"), modulus, "Keystone").toUR();

/** A scanner that reports whatever the test hands it, once mounted. */
function scannerOf(emit: (props: QrScannerProps) => void) {
  return function FakeScanner(props: QrScannerProps) {
    return <button onClick={() => emit(props)}>fake-scan</button>;
  };
}

function runtimeOf(send: RuntimePort["send"]): RuntimePort {
  return { send, onMessage: vi.fn(() => () => {}) };
}

function renderView(props: Partial<KeystoneConnectViewProps> & Pick<KeystoneConnectViewProps, "runtime">) {
  render(
    <KeystoneConnectView
      onConnected={vi.fn()}
      cameraDeniedHelp="Turn the camera on for Gleam."
      Scanner={scannerOf((p) => p.onComplete(accountUr))}
      {...props}
    />,
  );
}

async function scanToConfirm(send: RuntimePort["send"], props: Partial<KeystoneConnectViewProps> = {}) {
  renderView({ runtime: runtimeOf(send), ...props });
  fireEvent.click(screen.getByText("fake-scan"));
  await screen.findByRole("button", { name: "Connect" });
}

describe("KeystoneConnectView", () => {
  it("shows the full address to check against the Keystone, sends addHardwareWallet with the default name left to the background, and reports the wallet", async () => {
    const send = vi.fn().mockResolvedValue({ id: "w1" });
    const onConnected = vi.fn();
    await scanToConfirm(send as never, { onConnected });
    expect(screen.getByText("Check the address on your Keystone matches:")).toBeTruthy();
    expect(screen.getByText(await addressFromOwner(modulus.toString("base64url")))).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(onConnected).toHaveBeenCalledWith({ id: "w1" }));
    expect(send).toHaveBeenCalledWith({
      type: "addHardwareWallet",
      payload: {
        method: "keystone",
        publicKey: modulus.toString("base64url"),
        device: { kind: "keystone", xfp: "0a1b2c3d" },
      },
    });
  });

  it("sends a typed name", async () => {
    const send = vi.fn().mockResolvedValue({ id: "w1" });
    await scanToConfirm(send as never);
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: " Desk " } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]![0].payload.name).toBe("Desk");
  });

  it("shows the background's refusal, through the shell's rewrite when it has one", async () => {
    const send = vi.fn().mockRejectedValue(new Error('This address is already in Gleam as "Keystone 1".'));
    await scanToConfirm(send as never);
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already in Gleam");
    expect(screen.getByRole("button", { name: "Connect" })).toBeTruthy();
    cleanup();

    await scanToConfirm(send as never, { errorText: () => "Rewritten." });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Rewritten.");
  });

  it.each([
    ["camera-denied", /Turn the camera on for Gleam/],
    ["wrong-type", /not a Keystone Arweave account QR/],
  ] as const)("explains a %s scan error and can retry", async (error, text) => {
    renderView({ runtime: runtimeOf(vi.fn()), Scanner: scannerOf((p) => p.onError(error)) });
    fireEvent.click(screen.getByText("fake-scan"));
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("fake-scan")).toBeTruthy();
  });
});

describe("KeystoneConnectView for an air-gapped wallet", () => {
  it("asks for the pairing code and adds the wallet in the phone's words", async () => {
    const send = vi.fn().mockResolvedValue({ id: "w1" });
    renderView({ runtime: runtimeOf(send as never), airgap: true });
    expect(screen.getByText("Point the camera at the pairing code on your air-gapped wallet.")).toBeTruthy();
    expect(screen.getByText("Tap Pair with another device on your air-gapped wallet")).toBeTruthy();
    expect(screen.queryByText(/Keystone/)).toBeNull();

    fireEvent.click(screen.getByText("fake-scan"));
    await screen.findByRole("button", { name: "Add wallet" });
    expect(screen.getByText("Check that this matches the address on your air-gapped wallet before adding it.")).toBeTruthy();
    expect(screen.getByLabelText("Name").getAttribute("placeholder")).toBe("Air-gapped wallet");
    expect(screen.queryByText(/Keystone/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    await waitFor(() => expect(send).toHaveBeenCalled());
    expect(send.mock.calls[0]![0].payload).toMatchObject({ method: "keystone", device: { kind: "keystone", xfp: "0a1b2c3d" } });
  });

  it.each([
    ["wrong-type", "This isn't a pairing code. Open your air-gapped wallet, show its pairing code, then scan it here."],
    ["invalid", "Gleam couldn't read the QR code. Hold your wallet steady and try again."],
  ] as const)("explains a %s scan error without naming Keystone", async (error, text) => {
    renderView({ runtime: runtimeOf(vi.fn()), Scanner: scannerOf((p) => p.onError(error)), airgap: true });
    fireEvent.click(screen.getByText("fake-scan"));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
  });
});
