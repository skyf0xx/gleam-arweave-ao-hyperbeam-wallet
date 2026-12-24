import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform as render } from "../../../app-platform/testing";
import type { HardwareConnectViewProps } from "../../../app-platform/types";
import type { RuntimePort, WalletSummary } from "@gleam/core";
import { OnboardingView } from "./OnboardingView";
import { DERIVED_JWK } from "./standard-seed-key.testing";

vi.mock("./standard-seed-key", () => import("./standard-seed-key.testing"));

afterEach(() => {
  cleanup();
});

function fakeRuntime(overrides: Partial<RuntimePort> = {}): RuntimePort {
  return {
    send: vi.fn(),
    onMessage: vi.fn(() => () => {}),
    ...overrides,
  };
}

const GOOD_PASSWORD = "correct horse battery staple";

function openKeyfileImport() {
  fireEvent.click(screen.getByRole("button", { name: "I already have a wallet" }));
  fireEvent.click(screen.getByRole("button", { name: "Import a wallet" }));
  fireEvent.click(screen.getByRole("button", { name: "Keyfile" }));
}

describe("OnboardingView: create flow", () => {
  it("walks welcome -> password -> backup -> security phrase, and the download goes through the background", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: "wallet-1", name: "Wallet 1" }) // importWallet
      .mockResolvedValueOnce({ ok: true, filename: "wallet-1-arweave-keyfile.json" }) // downloadKeyfile
      .mockResolvedValueOnce(null) // getSecurityPhrase
      .mockResolvedValueOnce(undefined); // setSecurityPhrase
    const runtime = fakeRuntime({ send });
    const onComplete = vi.fn();

    const requestDownloadPermission = vi.fn(async () => true);
    render(
      <OnboardingView runtime={runtime} onComplete={onComplete} requestDownloadPermission={requestDownloadPermission} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Create a wallet" }));

    fireEvent.change(screen.getByPlaceholderText("At least 12 characters"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.change(screen.getByPlaceholderText("Re-enter your password"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.getByText("Your wallet is ready")).toBeTruthy());

    // The wallet's display name is a randomly chosen default
    // (`randomDefaultWalletName()`), not a value this test controls —
    // asserted as "some non-empty string", not a specific literal.
    expect(send).toHaveBeenNthCalledWith(1, {
      type: "importWallet",
      payload: {
        jwk: DERIVED_JWK,
        name: expect.any(String),
        password: GOOD_PASSWORD,
        source: { scheme: "standard-seeds", account: 0, seed: expect.any(String) },
      },
    });
    expect(send).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Backup options"), { target: { value: "keyfile" } });
    fireEvent.click(screen.getByRole("button", { name: "Download keyfile" }));
    await waitFor(() => expect(screen.getByText("Saved as wallet-1-arweave-keyfile.json")).toBeTruthy());
    expect(requestDownloadPermission).toHaveBeenCalledOnce();
    expect(send).toHaveBeenNthCalledWith(2, {
      type: "downloadKeyfile",
      payload: { walletId: "wallet-1", password: GOOD_PASSWORD },
    });
    // The background records the backup itself.
    expect(send).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Continue to wallet" }));
    await waitFor(() => expect(screen.getByText("Pick your anti-phishing phrase")).toBeTruthy());
    expect(onComplete).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Phrase"), { target: { value: "willow" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    expect(send).toHaveBeenNthCalledWith(4, { type: "setSecurityPhrase", payload: { word: "willow" } });
  });

  it("finishes onboarding instead of returning to Welcome when backup's back button is used", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: "wallet-1", name: "Wallet 1" }) // importWallet
      // A phrase kept from before a reset skips the phrase step.
      .mockResolvedValueOnce({ word: "harbor" }); // getSecurityPhrase
    const runtime = fakeRuntime({ send });
    const onComplete = vi.fn();

    render(<OnboardingView runtime={runtime} onComplete={onComplete} />);

    fireEvent.click(screen.getByRole("button", { name: "Create a wallet" }));
    fireEvent.change(screen.getByPlaceholderText("At least 12 characters"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.change(screen.getByPlaceholderText("Re-enter your password"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.getByText("Your wallet is ready")).toBeTruthy());

    // The wallet the user just created already exists, so going back must
    // not land on Welcome's "Create a wallet" — that would re-run
    // importWallet with a new password, which the vault rejects.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    expect(screen.queryByRole("button", { name: "Create a wallet" })).toBeNull();
    expect(screen.queryByText("Pick your anti-phishing phrase")).toBeNull();
  });

  async function reachBackup(send: RuntimePort["send"], requestDownloadPermission = vi.fn(async () => true)) {
    render(
      <OnboardingView
        runtime={fakeRuntime({ send })}
        onComplete={vi.fn()}
        requestDownloadPermission={requestDownloadPermission}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Create a wallet" }));
    fireEvent.change(screen.getByPlaceholderText("At least 12 characters"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.change(screen.getByPlaceholderText("Re-enter your password"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.getByText("Your wallet is ready")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Backup options"), { target: { value: "keyfile" } });
  }

  function downloadButton() {
    return screen.getByRole("button", { name: "Download keyfile" }) as HTMLButtonElement;
  }

  it.each([
    ["cancelled", "Saving the keyfile was cancelled."],
    ["failed", "The keyfile couldn't be saved."],
  ])("after a %s download, offers a retry and points to wallet settings", async (reason, message) => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: "wallet-1", name: "Wallet 1" }) // importWallet
      .mockResolvedValueOnce({ ok: false, reason }) // downloadKeyfile
      .mockResolvedValueOnce({ ok: true, filename: "wallet-1-arweave-keyfile.json" }); // retry
    await reachBackup(send);

    fireEvent.click(downloadButton());

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain(message));
    expect(screen.getByRole("alert").textContent).toContain("from this wallet's settings");
    expect(screen.getByText("Back up later")).toBeTruthy();
    await waitFor(() => expect(downloadButton().disabled).toBe(false));
    fireEvent.click(downloadButton());
    await waitFor(() => expect(screen.getByText("Saved as wallet-1-arweave-keyfile.json")).toBeTruthy());
    expect(send).toHaveBeenLastCalledWith({
      type: "downloadKeyfile",
      payload: { walletId: "wallet-1", password: expect.any(String) },
    });
    expect(screen.queryByRole("button", { name: "Download keyfile" })).toBeNull();
    expect(screen.getByRole("button", { name: "Continue to wallet" })).toBeTruthy();
  });

  it("explains a denied downloads permission and saves nothing", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: "wallet-1", name: "Wallet 1" }) // importWallet
      .mockReturnValueOnce(new Promise(() => {})) // downloadKeyfile, still waiting for the grant
      .mockResolvedValueOnce(undefined); // cancelKeyfileDownload
    await reachBackup(send, vi.fn(async () => false));

    fireEvent.click(downloadButton());

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("needs permission to manage downloads"));
    expect(downloadButton().disabled).toBe(false);
    expect(send).toHaveBeenLastCalledWith({ type: "cancelKeyfileDownload", payload: { walletId: "wallet-1" } });
  });

  it("drops the password after a successful download too", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: "wallet-1", name: "Wallet 1" }) // importWallet
      .mockResolvedValueOnce({ ok: true, filename: "wallet-1-arweave-keyfile.json" }); // downloadKeyfile
    await reachBackup(send);

    fireEvent.click(downloadButton());

    await waitFor(() => expect(screen.getByText("Saved as wallet-1-arweave-keyfile.json")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Download keyfile" })).toBeNull();
    expect(screen.getByRole("button", { name: "Continue to wallet" })).toBeTruthy();
  });

  it("surfaces a server-side rejection (e.g. common password) as an inline error", async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error("That password is too common."));
    const runtime = fakeRuntime({ send });

    render(<OnboardingView runtime={runtime} onComplete={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Create a wallet" }));

    fireEvent.change(screen.getByPlaceholderText("At least 12 characters"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.change(screen.getByPlaceholderText("Re-enter your password"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("too common"));
  });
});

describe("OnboardingView: import flow", () => {
  it("rejects an invalid keyfile with a specific reason before allowing continue", () => {
    const runtime = fakeRuntime();
    render(<OnboardingView runtime={runtime} onComplete={vi.fn()} />);

    openKeyfileImport();
    fireEvent.change(screen.getByPlaceholderText(/kty/), {
      target: { value: '{"not":"a jwk"}' },
    });

    expect(screen.getByRole("alert").textContent).toContain("isn't a valid Arweave keyfile");
    expect(screen.getByRole("button", { name: "Continue" })).toHaveProperty("disabled", true);
  });

  it("proceeds to the password step once a structurally valid JWK is pasted", () => {
    const runtime = fakeRuntime();
    render(<OnboardingView runtime={runtime} onComplete={vi.fn()} />);

    openKeyfileImport();
    fireEvent.change(screen.getByPlaceholderText(/kty/), {
      target: {
        value: JSON.stringify({
          kty: "RSA",
          e: "AQAB",
          n: "w".repeat(683),
          d: "d".repeat(10),
          p: "p".repeat(10),
          q: "q".repeat(10),
          dp: "d".repeat(10),
          dq: "d".repeat(10),
          qi: "q".repeat(10),
        }),
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Import a wallet")).toBeTruthy();
  });
});

const VALID_JWK = {
  kty: "RSA",
  e: "AQAB",
  n: "w".repeat(683),
  d: "d".repeat(10),
  p: "p".repeat(10),
  q: "q".repeat(10),
  dp: "d".repeat(10),
  dq: "d".repeat(10),
  qi: "q".repeat(10),
};

describe("OnboardingView: add-wallet mode", () => {
  it("starts from an Add wallet screen whose back button cancels", () => {
    const onCancel = vi.fn();
    render(
      <OnboardingView runtime={fakeRuntime()} mode="add-wallet" onComplete={vi.fn()} onCancel={onCancel} />,
    );

    expect(screen.getByText("Add wallet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("creates with the current password, never asking for a new one, then shows the backup", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: "wallet-2", name: "Opal" }) // importWallet
      .mockResolvedValueOnce({ ok: true, filename: "wallet-1-arweave-keyfile.json" }); // downloadKeyfile
    const onComplete = vi.fn();
    render(
      <OnboardingView runtime={fakeRuntime({ send })} mode="add-wallet" onComplete={onComplete} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Create a wallet" }));

    expect(screen.queryByPlaceholderText("Re-enter your password")).toBeNull();
    expect(screen.queryByText("Set a password")).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.getByText("Your wallet is ready")).toBeTruthy());
    expect(send).toHaveBeenNthCalledWith(1, {
      type: "importWallet",
      payload: {
        jwk: DERIVED_JWK,
        name: expect.any(String),
        password: GOOD_PASSWORD,
        source: { scheme: "standard-seeds", account: 0, seed: expect.any(String) },
      },
    });
    expect(send).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText("Backup options"), { target: { value: "later" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to wallet" }));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("shows a wrong-password rejection inline and clears the field", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error("That password didn't work. Use the password you unlock Gleam with."));
    render(<OnboardingView runtime={fakeRuntime({ send })} mode="add-wallet" onComplete={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "Create a wallet" }));
    const field = screen.getByPlaceholderText("Enter your password");
    fireEvent.change(field, { target: { value: "wrong password here" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("didn't work"));
    expect((screen.getByPlaceholderText("Enter your password") as HTMLInputElement).value).toBe("");
  });

  it("imports a keyfile with the current password and completes", async () => {
    const send = vi.fn().mockResolvedValueOnce({ id: "wallet-3", name: "Jade" });
    const onComplete = vi.fn();
    render(
      <OnboardingView runtime={fakeRuntime({ send })} mode="add-wallet" onComplete={onComplete} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Import a wallet" }));
    fireEvent.click(screen.getByRole("button", { name: "Keyfile" }));
    fireEvent.change(screen.getByPlaceholderText(/kty/), {
      target: { value: JSON.stringify(VALID_JWK) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    expect(send).toHaveBeenCalledWith({
      type: "importWallet",
      payload: { jwk: VALID_JWK, name: expect.any(String), password: GOOD_PASSWORD },
    });
  });

  it("sets a new password when every wallet so far is a hardware wallet", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce({ id: "wallet-2", name: "Jade" }) // importWallet
      .mockResolvedValueOnce({ word: "harbor" }); // getSecurityPhrase
    const onComplete = vi.fn();
    render(
      <OnboardingView runtime={fakeRuntime({ send })} mode="add-wallet" vaultHasPassword={false} onComplete={onComplete} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Import a wallet" }));
    fireEvent.click(screen.getByRole("button", { name: "Keyfile" }));
    fireEvent.change(screen.getByPlaceholderText(/kty/), {
      target: { value: JSON.stringify(VALID_JWK) },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByText("Set a password")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("At least 12 characters"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.change(screen.getByPlaceholderText("Re-enter your password"), {
      target: { value: GOOD_PASSWORD },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() => expect(onComplete).toHaveBeenCalledOnce());
    expect(send).toHaveBeenCalledWith({
      type: "importWallet",
      payload: { jwk: VALID_JWK, name: expect.any(String), password: GOOD_PASSWORD },
    });
    expect(send).toHaveBeenCalledWith({ type: "getSecurityPhrase", payload: undefined });
  });
});

describe("OnboardingView: start screens", () => {
  it("asks only new-or-existing on Welcome, keeping import and hardware a step away", () => {
    render(<OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} />);

    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Create a wallet",
      "I already have a wallet",
    ]);
  });

  it("steps back from import through its own screen and the existing-wallet screen to Welcome", () => {
    render(<OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} />);

    openKeyfileImport();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Recovery phrase" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Use an existing wallet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "I already have a wallet" })).toBeTruthy();
  });

  it("steps back from import through its own screen to the add-wallet list in add-wallet mode", () => {
    render(<OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode="add-wallet" />);

    fireEvent.click(screen.getByRole("button", { name: "Import a wallet" }));
    fireEvent.click(screen.getByRole("button", { name: "Keyfile" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Add wallet")).toBeTruthy();
  });
});

function openHardwareChoice(mode: "first-run" | "add-wallet" = "add-wallet") {
  if (mode === "first-run") fireEvent.click(screen.getByRole("button", { name: "I already have a wallet" }));
  fireEvent.click(screen.getByRole("button", { name: "Hardware wallet" }));
}

describe("OnboardingView: Connect Keystone", () => {
  it.each(["first-run", "add-wallet"] as const)("offers it from the %s start", (mode) => {
    const onConnectKeystone = vi.fn();
    render(
      <OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode={mode} onConnectKeystone={onConnectKeystone} />,
    );
    openHardwareChoice(mode);
    fireEvent.click(screen.getByRole("button", { name: "Keystone" }));
    expect(onConnectKeystone).toHaveBeenCalledOnce();
  });
});

describe("OnboardingView: a device the app connects itself", () => {
  let connectedWith: HardwareConnectViewProps | undefined;
  function FakeConnectView(props: HardwareConnectViewProps) {
    connectedWith = props;
    return <p>fake-connect</p>;
  }
  const platform = (openConnectPage = vi.fn()) =>
    fakeAppPlatform({ hardwareWallets: { openConnectPage, connectViews: { keystone: FakeConnectView }, signPanels: null } });

  it.each(["first-run", "add-wallet"] as const)(
    "shows its connect view as a screen from the %s start, then back returns there",
    (mode) => {
      const openConnectPage = vi.fn();
      render(<OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode={mode} />, platform(openConnectPage));
      openHardwareChoice(mode);
      fireEvent.click(screen.getByRole("button", { name: "Keystone" }));
      expect(screen.getByText("Connect Keystone")).toBeTruthy();
      expect(screen.getByText("fake-connect")).toBeTruthy();
      expect(openConnectPage).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole("button", { name: "Back" }));
      expect(screen.getByRole("button", { name: "Keystone" })).toBeTruthy();
    },
  );

  it("completes onboarding once the device's wallet is added", () => {
    const onComplete = vi.fn();
    render(<OnboardingView runtime={fakeRuntime()} onComplete={onComplete} mode="add-wallet" />, platform());
    openHardwareChoice();
    fireEvent.click(screen.getByRole("button", { name: "Keystone" }));
    connectedWith!.onConnected({ id: "w1" } as WalletSummary);
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("opens the connect page for a device without a view", () => {
    const openConnectPage = vi.fn();
    render(<OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode="add-wallet" />, platform(openConnectPage));
    openHardwareChoice();
    fireEvent.click(screen.getByRole("button", { name: "Ledger" }));
    expect(openConnectPage).toHaveBeenCalledWith("ledger");
  });

  it("opens the connect page for an air-gapped phone where the shell has no view for it", () => {
    const openConnectPage = vi.fn();
    render(<OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode="add-wallet" />, platform(openConnectPage));
    openHardwareChoice();
    fireEvent.click(screen.getByRole("button", { name: "Air-gapped phone" }));
    expect(openConnectPage).toHaveBeenCalledWith("airgap");
  });

  it("shows the shell's air-gapped wallet view under its own title", () => {
    const openConnectPage = vi.fn();
    render(
      <OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode="add-wallet" />,
      fakeAppPlatform({
        hardwareWallets: { openConnectPage, connectViews: { keystone: FakeConnectView, airgap: FakeConnectView }, signPanels: null },
      }),
    );
    openHardwareChoice();
    fireEvent.click(screen.getByRole("button", { name: "Air-gapped phone" }));
    expect(screen.getByText("Add air-gapped phone")).toBeTruthy();
    expect(screen.getByText("fake-connect")).toBeTruthy();
    expect(openConnectPage).not.toHaveBeenCalled();
  });
});

describe("OnboardingView: a shell with one device", () => {
  it.each(["first-run", "add-wallet"] as const)("offers it on the %s start and returns there from its connect view", (mode) => {
    function LedgerView() {
      return <p>fake-ledger</p>;
    }
    render(
      <OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode={mode} />,
      fakeAppPlatform({
        capabilities: { hardwareWallets: { ledger: true, keystone: false } },
        hardwareWallets: { openConnectPage: vi.fn(), connectViews: { ledger: LedgerView }, signPanels: null },
      }),
    );
    if (mode === "first-run") fireEvent.click(screen.getByRole("button", { name: "I already have a wallet" }));
    fireEvent.click(screen.getByRole("button", { name: "Ledger" }));
    expect(screen.getByText("fake-ledger")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: "Watch an address" })).toBeTruthy();
  });
});

describe("OnboardingView: Connect Ledger", () => {
  it.each(["first-run", "add-wallet"] as const)("offers it from the %s start", (mode) => {
    const onConnectLedger = vi.fn();
    render(
      <OnboardingView runtime={fakeRuntime()} onComplete={vi.fn()} mode={mode} onConnectLedger={onConnectLedger} />,
    );
    openHardwareChoice(mode);
    fireEvent.click(screen.getByRole("button", { name: "Ledger" }));
    expect(onConnectLedger).toHaveBeenCalledOnce();
  });
});
