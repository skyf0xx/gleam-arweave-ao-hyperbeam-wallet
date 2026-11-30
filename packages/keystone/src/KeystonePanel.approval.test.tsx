import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ArweaveSignature } from "@keystonehq/bc-ur-registry-arweave";
import { UR } from "@ngraveio/bc-ur";
import { airgapFingerprint, bytesToBase64Url, type DeviceSigningPayload } from "@gleam/core";
import type { QrScannerProps } from "./QrScanner";
import type { DeviceSignPanelProps } from "@gleam/app/src/approval/device-panels.tsx";
import { createKeystonePanel } from "./KeystonePanel";

const IDS = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"] as const;

beforeEach(() => {
  let next = 0;
  vi.spyOn(crypto, "randomUUID").mockImplementation(() => IDS[next++ % IDS.length]!);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const signatureOf = (fill: number) => Buffer.alloc(512, fill);
const signatureUr = (fill: number, id?: string) =>
  new ArweaveSignature(signatureOf(fill), id ? Buffer.from(id.replace(/-/g, ""), "hex") : undefined).toUR();

let lastScanner: QrScannerProps | undefined;
let scannerMounts = 0;
function FakeScanner(props: QrScannerProps) {
  lastScanner = props;
  scannerMounts += 1;
  return <p>fake-scanner</p>;
}
const Panel = createKeystonePanel({ Scanner: FakeScanner, cameraDeniedHelp: "Turn the camera on for Gleam." });

const dataItem = (byte: number): DeviceSigningPayload => ({
  kind: "dataItem",
  raw: Buffer.alloc(100, byte).toString("base64url"),
});

async function renderPanel(overrides: Partial<DeviceSignPanelProps> = {}) {
  const props: DeviceSignPanelProps = {
    payloads: [dataItem(1)],
    wallet: { method: "keystone", device: { kind: "keystone", xfp: "f23f9fd2" }, address: "a".repeat(43), publicKey: "pub" },
    onSignatures: vi.fn(),
    onActivity: vi.fn(),
    onError: vi.fn(),
    onScanning: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  const { container } = render(<Panel {...props} />);
  // The panel waits for the air-gapped check before it draws, unless it refuses the request first.
  await waitFor(() => expect(container.childElementCount + vi.mocked(props.onError).mock.calls.length).toBeGreaterThan(0));
  return props;
}

function scan(ur: UR) {
  fireEvent.click(screen.getByRole("button", { name: "Scan Keystone's signature" }));
  expect(lastScanner?.expectedType).toBe("arweave-signature");
  act(() => lastScanner!.onComplete(ur));
}

describe("KeystonePanel", () => {
  it("shows the request QR, then scans the signature and returns it as base64url", async () => {
    const props = await renderPanel();
    expect(screen.getByText("Scan this with your Keystone")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Signing request for Keystone" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Scan Keystone's signature" }));
    expect(screen.getByText("Confirm on your Keystone, then scan the signature it shows.")).toBeTruthy();
    act(() => lastScanner!.onComplete(signatureUr(9, IDS[0])));

    expect(props.onSignatures).toHaveBeenCalledWith([signatureOf(9).toString("base64url")]);
    expect(props.onError).not.toHaveBeenCalled();
  });

  it("bounds the QR by the viewport height as well as its width", async () => {
    await renderPanel();
    const frame = screen.getByRole("img", { name: "Signing request for Keystone" }).parentElement;
    expect(frame?.className).toMatch(/max-w-\[min\([^\]]*dvh\)\]/);
  });

  it("walks a batch item by item and returns the signatures in order", async () => {
    const props = await renderPanel({ payloads: [dataItem(1), dataItem(2)] });
    expect(screen.getByText("Item 1 of 2")).toBeTruthy();
    scan(signatureUr(1, IDS[0]));

    expect(screen.getByText("Item 2 of 2")).toBeTruthy();
    expect(props.onSignatures).not.toHaveBeenCalled();
    scan(signatureUr(2, IDS[1]));

    expect(props.onSignatures).toHaveBeenCalledWith([
      signatureOf(1).toString("base64url"),
      signatureOf(2).toString("base64url"),
    ]);
  });

  it("refuses a signature for another request and lets the user scan again", async () => {
    const props = await renderPanel();
    scan(signatureUr(1, IDS[1]));
    expect(screen.getByRole("alert").textContent).toMatch(/different request/);
    expect(props.onSignatures).not.toHaveBeenCalled();

    const mounts = scannerMounts;
    fireEvent.click(screen.getByRole("button", { name: "Scan again" }));
    expect(scannerMounts).toBeGreaterThan(mounts);
    act(() => lastScanner!.onComplete(signatureUr(1, IDS[0])));
    expect(props.onSignatures).toHaveBeenCalledTimes(1);
  });

  it("explains a QR of the wrong type", async () => {
    await renderPanel();
    scan(new UR(Buffer.from([0x01]), "arweave-crypto-account"));
    expect(screen.getByRole("alert").textContent).toMatch(/not a Keystone signature QR/);
  });

  it("explains a denied camera", async () => {
    await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Scan Keystone's signature" }));
    act(() => lastScanner!.onError("camera-denied"));
    expect(screen.getByRole("alert").textContent).toContain("Turn the camera on for Gleam.");
    fireEvent.click(screen.getByRole("button", { name: "Show the QR again" }));
    expect(screen.getByText("Scan this with your Keystone")).toBeTruthy();
  });

  it("reports scan progress as device activity", async () => {
    const props = await renderPanel();
    fireEvent.click(screen.getByRole("button", { name: "Scan Keystone's signature" }));
    act(() => lastScanner!.onProgress?.(40, { received: 2, total: 5 }));
    expect(props.onActivity).toHaveBeenCalled();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
  });

  it("refuses a transaction with too much data instead of showing a QR", async () => {
    const transaction: DeviceSigningPayload = {
      kind: "transaction",
      transaction: {
        format: 2,
        id: "",
        last_tx: "",
        owner: "pub",
        tags: [],
        target: "",
        quantity: "0",
        data: "",
        data_size: String(300 * 1024),
        data_root: "",
        reward: "0",
        signature: "",
      },
    };
    const props = await renderPanel({ payloads: [transaction] });
    expect(props.onError).toHaveBeenCalledWith(expect.stringMatching(/too much to show as a QR/));
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("refuses a request too large to show as a QR", async () => {
    const raw = Buffer.alloc(400 * 220, 3).toString("base64url");
    const props = await renderPanel({ payloads: [{ kind: "dataItem", raw }] });
    expect(props.onError).toHaveBeenCalledWith(expect.stringMatching(/too large to show as a QR/));
  });

  it("refuses a wallet without a master fingerprint", async () => {
    const props = await renderPanel({
      wallet: { method: "keystone", device: null, address: "a".repeat(43), publicKey: "pub" },
    });
    expect(props.onError).toHaveBeenCalledWith(expect.stringMatching(/master fingerprint/));
  });
});

describe("KeystonePanel for an air-gapped wallet", () => {
  const publicKey = bytesToBase64Url(new Uint8Array(512).fill(7));
  const airgapWallet = async () => ({
    method: "keystone" as const,
    device: { kind: "keystone" as const, xfp: await airgapFingerprint(publicKey) },
    address: "a".repeat(43),
    publicKey,
  });

  it("asks the user to scan with their air-gapped wallet and never names Keystone", async () => {
    const props = await renderPanel({ wallet: await airgapWallet() });
    expect(screen.queryByText(/Scan to sign/)).toBeNull();
    expect(screen.getByRole("img", { name: "Signing request" })).toBeTruthy();

    expect(props.onScanning).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole("button", { name: "I've signed on my phone" }));
    expect(props.onScanning).toHaveBeenLastCalledWith(true);
    expect(screen.getByText("Waiting for signature")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/Keystone/);

    act(() => lastScanner!.onComplete(signatureUr(9, IDS[0])));
    expect(props.onSignatures).toHaveBeenCalledWith([signatureOf(9).toString("base64url")]);
  });

  it.each([
    ["wrong-type", "This isn't a signature QR code. Approve the request on your air-gapped wallet, then scan the QR code it displays."],
    ["invalid", "Gleam couldn't read the QR code. Hold your air-gapped wallet steady and try again."],
  ] as const)("explains a %s scan error in its own words", async (error, text) => {
    await renderPanel({ wallet: await airgapWallet() });
    fireEvent.click(screen.getByRole("button", { name: "I've signed on my phone" }));
    act(() => lastScanner!.onError(error));
    expect(screen.getByRole("alert").textContent).toBe(text);
  });

  it("explains a signature for another request in its own words", async () => {
    await renderPanel({ wallet: await airgapWallet() });
    fireEvent.click(screen.getByRole("button", { name: "I've signed on my phone" }));
    act(() => lastScanner!.onComplete(signatureUr(9, IDS[1])));
    expect(screen.getByRole("alert").textContent).toBe(
      "This signature belongs to a different request. Scan the current request with your air-gapped wallet and try again.",
    );
  });
});
