import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ConnectApprovalPreview } from "@gleam/core";
import { ConnectionRequestScreen } from "./ConnectionRequestScreen";

afterEach(() => {
  cleanup();
});

const SCOPED_PREVIEW: ConnectApprovalPreview = {
  kind: "connect",
  requestedPermissions: ["ACCESS_ADDRESS", "ACCESS_TOKENS"],
  appInfo: null,
};

const SPEND_PREVIEW: ConnectApprovalPreview = {
  kind: "connect",
  requestedPermissions: ["ACCESS_ADDRESS", "SIGN_TRANSACTION"],
  appInfo: null,
};

describe("ConnectionRequestScreen (6.1 connection request)", () => {
  it("shows the origin and each requested scope in plain nouns", () => {
    render(
      <ConnectionRequestScreen
        origin="https://bazar.arweave.net"
        preview={SCOPED_PREVIEW}
        onReject={vi.fn()}
        onGrant={vi.fn()}
      />,
    );

    expect(screen.getByText("bazar.arweave.net")).toBeTruthy();
    expect(screen.getByText("See your address")).toBeTruthy();
    expect(screen.getByText("See your token balances")).toBeTruthy();
  });

  it("wraps a long host so its real domain stays on screen", () => {
    const host = `${"a".repeat(62)}.attacker-example.com`;
    render(<ConnectionRequestScreen origin={`https://${host}`} preview={SCOPED_PREVIEW} onReject={vi.fn()} onGrant={vi.fn()} />);
    expect(screen.getByText(host).className).toContain("break-all");
  });

  it("names the wallet the site will see", () => {
    render(
      <ConnectionRequestScreen
        origin="https://bazar.arweave.net"
        preview={SCOPED_PREVIEW}
        wallet={{ name: "Diamond", address: "weY8d0VhGi9BhGV3B-pkKVWA1ox_n8gzSK0H0J14uFk" }}
        onReject={vi.fn()}
        onGrant={vi.fn()}
      />,
    );

    expect(screen.getByText("Connecting as")).toBeTruthy();
    expect(screen.getByText("Diamond")).toBeTruthy();
  });

  it("never uses the word 'connection' or 'approval' for the scope itself (brand vocabulary rule)", () => {
    render(
      <ConnectionRequestScreen
        origin="https://bazar.arweave.net"
        preview={SCOPED_PREVIEW}
        onReject={vi.fn()}
        onGrant={vi.fn()}
      />,
    );

    expect(screen.queryByText(/\bconnection\b/i)).toBeNull();
    expect(screen.queryByText(/\bapproval\b/i)).toBeNull();
  });

  it("describes SIGN_TRANSACTION as requesting payments, with no risk notice", () => {
    render(
      <ConnectionRequestScreen
        origin="https://unknown-app.example"
        preview={SPEND_PREVIEW}
        onReject={vi.fn()}
        onGrant={vi.fn()}
      />,
    );

    expect(screen.getByText("Request payments")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("calls onGrant/onReject from their respective buttons", () => {
    const onGrant = vi.fn();
    const onReject = vi.fn();
    render(
      <ConnectionRequestScreen
        origin="https://bazar.arweave.net"
        preview={SCOPED_PREVIEW}
        onReject={onReject}
        onGrant={onGrant}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Grant" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(onGrant).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledTimes(1);
  });

  it("falls back to an origin-derived name when the dApp supplied no appInfo", () => {
    render(
      <ConnectionRequestScreen
        origin="https://bazar.arweave.net"
        preview={SCOPED_PREVIEW}
        onReject={vi.fn()}
        onGrant={vi.fn()}
      />,
    );

    expect(screen.getAllByText("Bazar")).toHaveLength(2);
  });

  it("names a www. site after its domain, not www, and shows its host without www.", () => {
    render(<ConnectionRequestScreen origin="https://www.permatell.xyz" preview={SCOPED_PREVIEW} onReject={vi.fn()} onGrant={vi.fn()} />);

    expect(screen.getAllByText("Permatell")).toHaveLength(2);
    expect(screen.queryByText("Www")).toBeNull();
    expect(screen.getByText("permatell.xyz")).toBeTruthy();
  });

  it("shows the dApp-supplied appInfo name instead of the origin-derived fallback", () => {
    const preview: ConnectApprovalPreview = {
      ...SCOPED_PREVIEW,
      appInfo: { name: "Permaswap", logo: null },
    };
    render(
      <ConnectionRequestScreen origin="https://bazar.arweave.net" preview={preview} onReject={vi.fn()} onGrant={vi.fn()} />,
    );

    expect(screen.getAllByText("Permaswap")).toHaveLength(2);
    expect(screen.queryByText("Bazar")).toBeNull();
  });

  it("renders the dApp-supplied logo when present", () => {
    const preview: ConnectApprovalPreview = {
      ...SCOPED_PREVIEW,
      appInfo: { name: "Permaswap", logo: "https://permaswap.example/logo.png" },
    };
    const { container } = render(
      <ConnectionRequestScreen origin="https://bazar.arweave.net" preview={preview} onReject={vi.fn()} onGrant={vi.fn()} />,
    );

    const img = container.querySelector("img") as HTMLImageElement | null;
    expect(img?.src).toBe("https://permaswap.example/logo.png");
  });

  it("falls back to the origin-derived letter tile when the logo fails to load", () => {
    const preview: ConnectApprovalPreview = {
      ...SCOPED_PREVIEW,
      appInfo: { name: "Permaswap", logo: "https://permaswap.example/logo.png" },
    };
    const { container } = render(
      <ConnectionRequestScreen origin="https://bazar.arweave.net" preview={preview} onReject={vi.fn()} onGrant={vi.fn()} />,
    );

    const img = container.querySelector("img") as HTMLImageElement;
    fireEvent.error(img);

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("B")).toBeTruthy();
  });

  it("shows bidi and zero-width characters in the site's name as code points, isolated from the copy around it", () => {
    const preview: ConnectApprovalPreview = {
      ...SCOPED_PREVIEW,
      appInfo: { name: "Perma\u202eswap\u200b", logo: null },
    };
    const { container } = render(
      <ConnectionRequestScreen origin="https://bazar.arweave.net" preview={preview} onReject={vi.fn()} onGrant={vi.fn()} />,
    );

    const runs = Array.from(container.querySelectorAll("bdi"));
    expect(runs).toHaveLength(2);
    for (const run of runs) expect(run.textContent).toBe("Perma<U+202E>swap<U+200B>");
    expect(screen.getByText(/wants to:/).textContent).toBe("Perma<U+202E>swap<U+200B> wants to:");
    expect(container.textContent).not.toMatch(/[\u202e\u200b]/);
  });
});
