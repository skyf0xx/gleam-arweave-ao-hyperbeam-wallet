import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import { airgapFingerprint, bytesToBase64Url, type RuntimePort, type WalletState } from "@gleam/core";
import { sortByName, WalletSwitcherView } from "./WalletSwitcherView";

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

const STATE: WalletState = {
  wallets: [
    {
      id: "wallet-1",
      address: "aB3k4f9qP2xR8m1tN6vW3jL7yH0sD9eK5cF9fQx",
      name: "Wallet One",
      method: "jwk",
      publicKey: "pub1",
      createdAt: 0,
      updatedAt: 0,
      backupConfirmedAt: null,
    },
    {
      id: "wallet-2",
      address: "Kx7p2mNwR4tL9jH6vD3sF8eQ1cA5bY0abcdefgh",
      name: "Trading",
      method: "jwk",
      publicKey: "pub2",
      createdAt: 0,
      updatedAt: 0,
      backupConfirmedAt: null,
    },
  ],
  activeWalletId: "wallet-1",
  session: null,
};

describe("WalletSwitcherView (7.1 wallet-switcher)", () => {
  it("stacks a watch-only wallet after the others, unlabelled", async () => {
    const [first, second] = STATE.wallets;
    const send = vi.fn().mockResolvedValue({ ...STATE, wallets: [first, { ...second!, method: "watch", publicKey: "" }] });
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Trading")).toBeTruthy());
    // Watch-only wallets stack last; the card carries no label for it.
    const position = screen.getByText("Wallet One").compareDocumentPosition(screen.getByText("Trading"));
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/Watch only/)).toBeNull();
  });

  it("keeps one phrase's Standard Seeds accounts together, in account order, labelled by number", async () => {
    const [first] = STATE.wallets;
    const seed = "Qm3xV8cNb2KdLp5TrYh7ZsJ4GwF9AeU1oRnM6iBtR7v";
    const wallet = (name: string, address: string, source?: WalletState["wallets"][number]["source"]) => ({
      ...first!,
      id: name,
      name,
      address,
      ...(source ? { source } : {}),
    });
    const wallets = [
      wallet("Zircon", "weY8k2mPq9Lr4TnZx7BvC3Hd5JsA1GfE6uWoRyN0uFk", { scheme: "standard-seeds", account: 2, seed }),
      wallet("Halo", "Kx7p2mNwR4tL9jH6vD3sF8eQ1cA5bY0abcdefghijkl"),
      // Stored before `seed` existed: wallet number 0 is its own phrase's.
      wallet("Glint", seed, { scheme: "standard-seeds", account: 0 }),
      wallet("Prism", "Zp4wq7Hn2LkV9xT3mRbE6sYc1uJdA5fG8oWiK0e8sLc", { scheme: "classic", account: 0 }),
    ];
    const send = vi.fn().mockResolvedValue({ ...STATE, wallets, activeWalletId: "Halo" });
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Zircon")).toBeTruthy());
    const names = screen.getAllByRole("button").map((button) => button.textContent ?? "");
    const order = ["Glint", "Zircon", "Halo", "Prism"].map((name) => names.findIndex((text) => text.startsWith(name)));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(names[order[0]!]).toContain("Account 1");
    expect(names[order[1]!]).toContain("Account 3");
    // A classic phrase wallet has no account number to show.
    expect(names[order[3]!]).not.toContain("Account");
  });

  it("labels a phone in Airgap mode as an air-gapped wallet and a Keystone as Keystone", async () => {
    const [first, second] = STATE.wallets;
    const publicKey = bytesToBase64Url(new Uint8Array(512).fill(7));
    const wallets = [
      { ...first!, method: "keystone" as const, device: { kind: "keystone" as const, xfp: "f23f9fd2" }, publicKey },
      { ...second!, method: "keystone" as const, device: { kind: "keystone" as const, xfp: await airgapFingerprint(publicKey) }, publicKey },
    ];
    const send = vi.fn().mockResolvedValue({ ...STATE, wallets });
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Trading").closest("button")?.textContent).toContain("Air-gapped phone"));
    await waitFor(() => expect(screen.getByText("Wallet One").closest("button")?.textContent).toContain("Keystone"));
    expect(screen.getByText("Trading").closest("button")?.textContent).not.toContain("Keystone");
  });

  it("lists every wallet from getState and marks the active one", async () => {
    const send = vi.fn().mockResolvedValue(STATE);
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());
    expect(screen.getByText("Trading")).toBeTruthy();
    expect(send).toHaveBeenCalledWith({ type: "getState", payload: undefined });
  });

  it("lists wallets by name, whichever is active or saved first", async () => {
    const [first, second] = STATE.wallets;
    const send = vi.fn().mockResolvedValue({ ...STATE, wallets: [second, first], activeWalletId: "wallet-2" });
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());
    const position = screen.getByText("Trading").compareDocumentPosition(screen.getByText("Wallet One"));
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Trading").closest("button")?.getAttribute("aria-current")).toBe("true");
  });

  it("sorts names naturally, ignoring case", () => {
    const named = (name: string) => ({ ...STATE.wallets[0]!, id: name, name });
    const sorted = sortByName([named("wallet 10"), named("Wallet 2"), named("alpha")], "en").map((wallet) => wallet.name);
    expect(sorted).toEqual(["alpha", "Wallet 2", "wallet 10"]);
  });

  it("calls switchWallet with the tapped row's walletId, then onSwitched", async () => {
    const send = vi.fn().mockResolvedValueOnce(STATE).mockResolvedValueOnce(undefined);
    const onSwitched = vi.fn();
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={onSwitched} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Trading")).toBeTruthy());
    fireEvent.click(screen.getByText("Trading"));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({ type: "switchWallet", payload: { walletId: "wallet-2" } }),
    );
    await waitFor(() => expect(onSwitched).toHaveBeenCalledWith("wallet-2"));
  });

  it("copies a closed card's address on a click on it, without switching to that wallet", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const send = vi.fn().mockResolvedValue(STATE);
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    fireEvent.click((await screen.findAllByText("Kx7p"))[0]!);

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(STATE.wallets[1]!.address));
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "switchWallet" }));
  });

  it("does not call switchWallet when tapping the already-active wallet", async () => {
    const send = vi.fn().mockResolvedValue(STATE);
    const onSwitched = vi.fn();
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={onSwitched} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());
    fireEvent.click(screen.getByText("Wallet One"));

    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "switchWallet" }));
    expect(onSwitched).not.toHaveBeenCalled();
  });

  it("shows the network error banner and retries on a failed load", async () => {
    let stateReads = 0;
    const send = vi.fn().mockImplementation(async (message: { type: string }) => {
      if (message.type !== "getState") return undefined;
      stateReads += 1;
      if (stateReads === 1) throw new Error("unreachable");
      return STATE;
    });
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText(/couldn't reach the network/i)).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());
  });

  it("renders each wallet row with its own address-seeded avatar, matching the main screen's account pill", async () => {
    const send = vi.fn().mockResolvedValue(STATE);
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());

    const walletOneAvatar = screen.getByRole("img", { name: "Wallet One avatar" });
    const tradingAvatar = screen.getByRole("img", { name: "Trading avatar" });
    expect(walletOneAvatar.innerHTML).not.toBe("");
    expect(tradingAvatar.innerHTML).not.toBe("");
    expect(walletOneAvatar.innerHTML).not.toBe(tradingAvatar.innerHTML);
    expect(screen.queryByText("W")).toBeNull();
    expect(screen.queryByText("T")).toBeNull();
  });

  it("prints the open wallet's avatar as a watermark on its card and on no closed card", async () => {
    const send = vi.fn().mockResolvedValue(STATE);
    const { container } = render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={vi.fn()} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());

    const watermarks = container.querySelectorAll('[data-stack-key="wallet-1"] > img[aria-hidden="true"]');
    expect(watermarks).toHaveLength(1);
    expect(watermarks[0]!.getAttribute("src")).toBe(screen.getByRole("img", { name: "Wallet One avatar" }).querySelector("img")!.getAttribute("src"));
    expect(container.querySelector('[data-stack-key="wallet-2"] > img')).toBeNull();
  });

  it("calls onBack when the header back button is pressed", async () => {
    const onBack = vi.fn();
    const send = vi.fn().mockResolvedValue(STATE);
    render(<WalletSwitcherView runtime={fakeRuntime({ send })} onSwitched={vi.fn()} onBack={onBack} onAddWallet={vi.fn()} onManage={vi.fn()} />);

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("calls onAddWallet when Add wallet is pressed", async () => {
    const onAddWallet = vi.fn();
    const send = vi.fn().mockResolvedValue(STATE);
    render(
      <WalletSwitcherView
        runtime={fakeRuntime({ send })}
        onSwitched={vi.fn()}
        onBack={vi.fn()}
        onAddWallet={onAddWallet}
        onManage={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByText("Wallet One")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    expect(onAddWallet).toHaveBeenCalledOnce();
  });

  it("calls onManage with the wallet's id when its manage chevron is pressed", async () => {
    const onManage = vi.fn();
    const send = vi.fn().mockResolvedValue(STATE);
    render(
      <WalletSwitcherView
        runtime={fakeRuntime({ send })}
        onSwitched={vi.fn()}
        onBack={vi.fn()}
        onAddWallet={vi.fn()}
        onManage={onManage}
      />,
    );

    await waitFor(() => expect(screen.getByText("Trading")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Manage Trading" }));
    expect(onManage).toHaveBeenCalledWith("wallet-2");
  });

  it("switches, not opens details, when a closed card is tapped", async () => {
    const onManage = vi.fn();
    const onSwitched = vi.fn();
    const send = vi.fn().mockImplementation(async (message: { type: string }) => (message.type === "getState" ? STATE : undefined));
    render(
      <WalletSwitcherView
        runtime={fakeRuntime({ send })}
        onSwitched={onSwitched}
        onBack={vi.fn()}
        onAddWallet={vi.fn()}
        onManage={onManage}
      />,
    );

    await waitFor(() => expect(screen.getByText("Trading")).toBeTruthy());
    fireEvent.click(screen.getByText("Trading"));
    await waitFor(() => expect(onSwitched).toHaveBeenCalledWith("wallet-2"));
    expect(onManage).not.toHaveBeenCalled();
  });
});
