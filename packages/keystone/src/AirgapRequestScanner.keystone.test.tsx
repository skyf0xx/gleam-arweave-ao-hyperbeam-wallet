import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { UR } from "@ngraveio/bc-ur";
import { bytesToBase64Url } from "@gleam/core";
import { createAirgapRequestScanner } from "./AirgapRequestScanner";
import type { QrScannerProps } from "./QrScanner";
import { buildKeystoneSignRequest } from "./sign-request";

afterEach(() => {
  cleanup();
});

let lastScanner: QrScannerProps | undefined;

function FakeScanner(props: QrScannerProps) {
  lastScanner = props;
  return null;
}

const Scanner = createAirgapRequestScanner(FakeScanner);

function mount() {
  const onRequest = vi.fn();
  const onError = vi.fn();
  render(<Scanner progressLabel={({ received, total }) => `Scanning · ${received} of ${total}`} onRequest={onRequest} onError={onError} />);
  return { onRequest, onError };
}

describe("AirgapRequestScanner", () => {
  it("counts the frames read and hands over the decoded request", () => {
    const { onRequest } = mount();
    expect(lastScanner!.expectedType).toBe("arweave-sign-request");
    act(() => lastScanner!.onProgress!(50, { received: 3, total: 6 }));
    expect(screen.getByText("Scanning · 3 of 6")).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("3");

    const message = bytesToBase64Url(new TextEncoder().encode("hi"));
    act(() => lastScanner!.onComplete(buildKeystoneSignRequest({ kind: "message", data: message }, "ba7816bf").ur));
    expect(onRequest).toHaveBeenCalledWith(expect.objectContaining({ kind: "message", data: message, xfp: "ba7816bf" }));
  });

  it("reports a garbled scan as unreadable and another QR as unsupported", () => {
    const { onError } = mount();
    act(() => lastScanner!.onError("invalid"));
    expect(onError).toHaveBeenLastCalledWith("unreadable");
    act(() => lastScanner!.onError("wrong-type"));
    expect(onError).toHaveBeenLastCalledWith("unsupported");
    act(() => lastScanner!.onComplete(new UR(Buffer.from([0xff]), "arweave-sign-request")));
    expect(onError).toHaveBeenLastCalledWith("unsupported");
    act(() => lastScanner!.onError("camera-denied"));
    expect(onError).toHaveBeenLastCalledWith("camera-denied");
  });
});
