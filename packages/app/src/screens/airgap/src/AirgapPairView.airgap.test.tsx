import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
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
    render(<AirgapPairView wallet={wallet} signer={signer} onDone={onDone} />);
    expect(screen.getByTestId("pairing-qr").textContent).toBe("Pair Starlight:modulus");
    expect(screen.getByText("Choose Air-gapped wallet")).toBeTruthy();
    expect(screen.getByText("Scan to add Starlight")).toBeTruthy();
    expect(screen.queryByText("Your keys never leave this device.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "How pairing works" }));
    expect(screen.getByRole("button", { name: "How pairing works" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Your online device (e.g. browser) sends signing requests.")).toBeTruthy();
    expect(screen.getByText("Your keys never leave this device.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onDone).toHaveBeenCalled();
  });
});
