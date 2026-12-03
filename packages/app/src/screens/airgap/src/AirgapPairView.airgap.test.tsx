import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import type { WalletSummary } from "@gleam/core";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import type { AirgapSignerPort } from "../../../app-platform/types";
import { AirgapPairView } from "./AirgapPairView";

afterEach(() => {
  cleanup();
});

const wallet = { id: "wallet-1", name: "Starlight", address: "weY8d0".padEnd(43, "k"), publicKey: "modulus" } as WalletSummary;

const signer: AirgapSignerPort = {
  RequestScanner: () => null,
  PairingQr: ({ publicKey, label }) => <p data-testid="pairing-qr">{`${label}:${publicKey}`}</p>,
  SignatureQr: () => null,
};

describe("AirgapPairView", () => {
  it("shows the wallet's pairing QR and how to add it in the browser", () => {
    const onDone = vi.fn();
    const { container } = render(<AirgapPairView wallet={wallet} signer={signer} sheetContainer={document.body} onDone={onDone} />);
    expect(screen.getByTestId("pairing-qr").textContent).toBe("Pair Starlight:modulus");
    expect(screen.getByText("Choose Hardware wallet, then Air-gapped phone")).toBeTruthy();
    expect(screen.getByText("Scan to add Starlight")).toBeTruthy();
    expect(screen.queryByText("Your keys never leave this device.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How pairing works" }));
    const sheet = within(screen.getByRole("dialog", { name: "How pairing works" }));
    expect(sheet.getByText("Your online device (e.g. browser) sends signing requests.")).toBeTruthy();
    expect(sheet.getByText("Your keys never leave this device.")).toBeTruthy();
    fireEvent.click(sheet.getByRole("button", { name: "Done" }));
    expect(onDone).not.toHaveBeenCalled();

    fireEvent.click(within(container).getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalled();
  });
});
