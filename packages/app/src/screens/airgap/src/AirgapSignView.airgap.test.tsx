import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { AO_TOKEN, type AirgapSignReview, type RuntimePort, type WalletSummary } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform as render } from "../../../app-platform/testing";
import type {
  AirgapRequestScannerProps,
  AirgapSignerPort,
  CameraPermission,
  CameraPermissionPort,
} from "../../../app-platform/types";
import { AirgapSignView } from "./AirgapSignView";

afterEach(() => {
  cleanup();
});

const RECIPIENT = "q8Vt".padEnd(43, "r");
const AO = AO_TOKEN.processId!;
const SCANNED = { kind: "dataItem" as const, data: "AQID", xfp: "ba7816bf", saltLength: 32, requestId: "9b1d" };

const wallet = { id: "wallet-1", name: "Starlight", address: "weY8d0".padEnd(43, "k"), publicKey: "pk" } as WalletSummary;

const TRANSFER: AirgapSignReview = {
  id: "review-1",
  summary: { kind: "aoTransfer", process: AO, recipient: RECIPIENT, quantity: "5000000000000", dataSize: 1 },
  tags: [
    { name: "Action", value: "Transfer" },
    { name: "Recipient", value: RECIPIENT },
    { name: "Quantity", value: "5000000000000" },
    { name: "X-Note", value: "gift" },
  ],
  // Gleam's own sends carry one space as their data.
  dataPreview: " ",
};

let scanner: AirgapRequestScannerProps | null = null;

const signer: AirgapSignerPort = {
  RequestScanner: (props) => {
    scanner = props;
    return <div data-testid="scanner" />;
  },
  PairingQr: () => null,
  SignatureQr: ({ signature, requestId }) => <p data-testid="signature-qr">{`${signature}:${requestId}`}</p>,
};

function camera(initial: CameraPermission, afterRequest: CameraPermission = initial): CameraPermissionPort & { openSettings: ReturnType<typeof vi.fn> } {
  return { status: async () => initial, request: async () => afterRequest, openSettings: vi.fn(async () => undefined) };
}

function runtimeFor(review: AirgapSignReview | Error) {
  const send = vi.fn(async ({ type }: { type: string; payload: unknown }) => {
    if (type === "prepareAirgapRequest") {
      if (review instanceof Error) throw review;
      return review;
    }
    if (type === "signAirgapRequest") return { signature: "c2ln" };
    return undefined;
  });
  return { runtime: { send: send as unknown as RuntimePort["send"], onMessage: () => () => {} }, send };
}

function mount(
  review: AirgapSignReview | Error = TRANSFER,
  cameraPermission: CameraPermissionPort = camera("granted"),
  port: AirgapSignerPort = signer,
) {
  const { runtime, send } = runtimeFor(review);
  const onDone = vi.fn();
  render(
    <AirgapSignView runtime={runtime} wallet={wallet} signer={port} onDone={onDone} />,
    fakeAppPlatform({ runtime, cameraPermission }),
  );
  return { send, onDone };
}

async function scan() {
  await screen.findByTestId("scanner");
  await act(async () => scanner!.onRequest(SCANNED));
}

describe("AirgapSignView: signing", () => {
  it("reviews the transfer the runtime read from the request, signs it, and shows the signature", async () => {
    const { send } = mount();
    await scan();

    expect(screen.getByText("Review request")).toBeTruthy();
    expect(screen.getByText("5 AO")).toBeTruthy();
    expect(screen.getByText("Starlight")).toBeTruthy();
    expect(screen.getByText("Transfer")).toBeTruthy();
    expect(screen.getByText("Other tags: 1")).toBeTruthy();
    expect(screen.getByText("X-Note")).toBeTruthy();
    expect(send).toHaveBeenCalledWith({
      type: "prepareAirgapRequest",
      payload: { walletId: "wallet-1", kind: "dataItem", data: "AQID", xfp: "ba7816bf", saltLength: 32 },
    });

    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    expect((await screen.findByTestId("signature-qr")).textContent).toBe("c2ln:9b1d");
    expect(send).toHaveBeenCalledWith({ type: "signAirgapRequest", payload: { id: "review-1" } });
    expect(screen.getByText("Click I've signed on my phone and show it this QR")).toBeTruthy();
  });

  it("guards Sign against overlay taps only while the review is up", async () => {
    let blocked: (() => void) | undefined;
    const release = vi.fn();
    const guardTaps = vi.fn((onBlocked: () => void) => {
      blocked = onBlocked;
      return release;
    });
    mount(TRANSFER, camera("granted"), { ...signer, guardTaps });
    await screen.findByTestId("scanner");
    expect(guardTaps).not.toHaveBeenCalled();

    await scan();
    await screen.findByRole("button", { name: "Sign" });
    expect(guardTaps).toHaveBeenCalledTimes(1);
    act(() => blocked!());
    expect(screen.getByText(/another app/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Sign" }));
    await screen.findByTestId("signature-qr");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("drops the request when the user rejects it", async () => {
    const { send, onDone } = mount();
    await scan();
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(send).toHaveBeenCalledWith({ type: "discardAirgapRequest", payload: { id: "review-1" } });
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "signAirgapRequest" }));
    expect(onDone).toHaveBeenCalled();
  });

  it("shows an unknown token in raw units rather than guessing its decimals", async () => {
    mount({ ...TRANSFER, summary: { kind: "aoTransfer", process: "p".repeat(43), recipient: RECIPIENT, quantity: "5000", dataSize: 1 } });
    await scan();
    expect(screen.getByText("5000 raw units")).toBeTruthy();
  });

  it("shows a binary message as hex and a text message through UntrustedText", async () => {
    mount({ id: "m", summary: { kind: "message", text: null, size: 2 }, tags: [], messageHex: "00ff" });
    await scan();
    expect(screen.getByText("00ff")).toBeTruthy();
    cleanup();

    mount({ id: "m", summary: { kind: "message", text: "Sign in‮", size: 10 }, tags: [] });
    await scan();
    expect(screen.queryByText("Sign in‮")).toBeNull();
    expect(screen.getByText(/Sign in/)).toBeTruthy();
  });

  it("shows a data item's data, and the rest of it on Show all", async () => {
    const code = 'Send({ Target = "x" })';
    mount({ id: "d", summary: { kind: "dataItem", target: AO, dataSize: code.length }, tags: [{ name: "Action", value: "Eval" }], dataPreview: code });
    await scan();
    expect(screen.getByText(code)).toBeTruthy();
    cleanup();

    const full = `${"a".repeat(500)} Withdraw all.`;
    mount({ id: "d", summary: { kind: "dataItem", target: AO, dataSize: full.length }, tags: [], dataPreview: `${"a".repeat(500)}…`, dataFull: full });
    await scan();
    expect(screen.queryByText(/Withdraw all/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(await screen.findByText(/Withdraw all/)).toBeTruthy();
  });

  it("shows an AO transfer's data beside the send, and none for Gleam's own placeholder", async () => {
    mount();
    await scan();
    expect(screen.getByText("5 AO")).toBeTruthy();
    expect(screen.queryByText("Data")).toBeNull();
    cleanup();

    const code = 'Send({ Target = "x" })';
    mount({ ...TRANSFER, summary: { ...TRANSFER.summary, dataSize: code.length } as AirgapSignReview["summary"], dataPreview: code });
    await scan();
    expect(screen.getByText("5 AO")).toBeTruthy();
    expect(screen.getByText("Data")).toBeTruthy();
    expect(screen.getByText(code)).toBeTruthy();
    expect(screen.getByText(`${code.length} bytes`)).toBeTruthy();
  });

  it("shows the whole of a cut message on Show all", async () => {
    const full = `${"a".repeat(500)} Withdraw all.`;
    mount({ id: "m", summary: { kind: "message", text: `${"a".repeat(500)}…`, size: full.length }, tags: [], messageFull: full });
    await scan();
    expect(screen.queryByText(/Withdraw all/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all" }));
    expect(await screen.findByText(/Withdraw all/)).toBeTruthy();
  });
});

describe("AirgapSignView: failures", () => {
  it("explains a request the runtime refused", async () => {
    mount(new Error("The request is for another account."));
    await scan();
    expect(screen.getByText("Can't sign this request")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Scan another" }));
    expect(await screen.findByTestId("scanner")).toBeTruthy();
  });

  it("explains an unreadable or incomplete scan and scans again", async () => {
    mount();
    await screen.findByTestId("scanner");
    act(() => scanner!.onError("unreadable"));
    expect(screen.getByText("Couldn't read this request")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByTestId("scanner")).toBeTruthy();
  });

  it("asks for the camera before opening it", async () => {
    mount(TRANSFER, camera("prompt", "granted"));
    expect(await screen.findByText("Allow camera access")).toBeTruthy();
    expect(screen.queryByTestId("scanner")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Allow camera" }));
    expect(await screen.findByTestId("scanner")).toBeTruthy();
  });

  it("sends a denied camera to the settings page", async () => {
    const port = camera("denied");
    mount(TRANSFER, port);
    expect(await screen.findByText("Camera access is off")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    await waitFor(() => expect(port.openSettings).toHaveBeenCalled());
  });

  it("shows the denied screen when the camera itself refuses", async () => {
    mount();
    await screen.findByTestId("scanner");
    act(() => scanner!.onError("camera-denied"));
    expect(screen.getByText("Camera access is off")).toBeTruthy();
  });
});
