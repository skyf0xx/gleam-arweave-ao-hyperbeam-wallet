import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import { fakeAppPlatform, memoryQueryCache, renderWithPlatform as render } from "../app-platform/testing";
import { airgapFingerprint, bytesToBase64Url, type ApprovalRequest, type RuntimePort, type ThemeSettings, type WalletState } from "@gleam/core";
import { ApprovalRoot } from "./ApprovalRoot";

vi.mock("../screens/onboarding/src/standard-seed-key", () => import("../screens/onboarding/src/standard-seed-key.testing"));

afterEach(() => {
  cleanup();
});

const CONNECT_REQUEST: ApprovalRequest = {
  requestId: "req-1",
  origin: "https://bazar.arweave.net",
  kind: "connect",
  preview: { kind: "connect", requestedPermissions: ["ACCESS_ADDRESS"], appInfo: null },
  createdAt: 0,
};

const WALLET_SUMMARY = {
  id: "wallet-1",
  address: "addr-1",
  name: "Main",
  method: "jwk" as const,
  publicKey: "pub",
  createdAt: 0,
  updatedAt: 0,
  backupConfirmedAt: null,
};

const UNLOCKED_STATE: WalletState = {
  wallets: [WALLET_SUMMARY],
  activeWalletId: "wallet-1",
  session: { unlockedAt: 0, lastActivityAt: 0, autoLockTimeout: "never", unlockedWalletIds: ["wallet-1"] },
};

function fakeRuntime(overrides: Partial<RuntimePort> = {}): RuntimePort {
  return {
    send: vi.fn(),
    onMessage: vi.fn(() => () => {}),
    ...overrides,
  };
}

/**
 * This window mounts `ApprovalRoot` directly, never `<App>` (see
 * `ApprovalRoot.tsx`'s own doc comment) — so this must independently
 * prove the stored theme preference is actually applied here, not just
 * assume App.tsx's wiring covers it.
 */
describe("ApprovalRoot theme application (provider-bridge closing wallet-core's approval-window gap)", () => {
  it("applies data-theme='dark' on the root once getThemePreference resolves dark", async () => {
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getState") return { wallets: [WALLET_SUMMARY], activeWalletId: "wallet-1", session: null };
      if (message.type === "getApproval") return CONNECT_REQUEST;
      if (message.type === "getThemePreference") return { theme: "dark" } satisfies ThemeSettings;
      throw new Error(`unexpected message ${message.type}`);
    });

    const { container } = render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={fakeRuntime({ send: send as never })} />);

    await waitFor(() => {
      expect(container.querySelector('[data-theme="dark"]')).toBeTruthy();
    });
    // The page behind the root turns dark too, not only the root.
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    document.documentElement.removeAttribute("data-theme");
  });

  it("omits data-theme when the stored preference is light", async () => {
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getState") return { wallets: [WALLET_SUMMARY], activeWalletId: "wallet-1", session: null };
      if (message.type === "getApproval") return CONNECT_REQUEST;
      if (message.type === "getThemePreference") return { theme: "light" } satisfies ThemeSettings;
      throw new Error(`unexpected message ${message.type}`);
    });

    const { container } = render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={fakeRuntime({ send: send as never })} />);

    document.documentElement.setAttribute("data-theme", "dark");
    await waitFor(() => {
      expect(container.querySelector("[data-theme]")).toBeNull();
      expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
    });
  });

  it("falls back to light rather than throwing when getThemePreference rejects", async () => {
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getState") return { wallets: [WALLET_SUMMARY], activeWalletId: "wallet-1", session: null };
      if (message.type === "getApproval") return CONNECT_REQUEST;
      if (message.type === "getThemePreference") throw new Error("not registered");
      throw new Error(`unexpected message ${message.type}`);
    });

    const { container } = render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={fakeRuntime({ send: send as never })} />);

    await waitFor(() => {
      expect(container.querySelector("[data-theme]")).toBeNull();
    });
  });
});

const SIGN_MESSAGE_REQUEST: ApprovalRequest = {
  requestId: "req-2",
  origin: "https://bazar.arweave.net",
  kind: "signMessage",
  preview: {
    kind: "signMessage",
    recipient: null,
    amount: null,
    fee: null,
    token: null,
    tokenDenomination: null,
    tokenTicker: null,
    decodedData: "hello",
    tags: [],
    payloadHash: "ab".repeat(32),
    items: null,
  },
  createdAt: 0,
};

const ADD_TOKEN_REQUEST: ApprovalRequest = {
  requestId: "req-3",
  origin: "https://bazar.arweave.net",
  kind: "addToken",
  preview: { kind: "addToken", processId: "p".repeat(43), ticker: "TKN", name: "Token", address: "addr-1" },
  createdAt: 0,
};

function runtimeResolvingWith(request: ApprovalRequest, resolveApproval: () => Promise<void>): RuntimePort {
  const send = vi.fn(async (message: { type: string }) => {
    if (message.type === "getState") return UNLOCKED_STATE;
    if (message.type === "getApproval") return request;
    if (message.type === "getThemePreference") return { theme: "light" } satisfies ThemeSettings;
    if (message.type === "resolveApproval") return resolveApproval();
    throw new Error(`unexpected message ${message.type}`);
  });
  return fakeRuntime({ send: send as never });
}

describe("ApprovalRoot auto-lock activity", () => {
  it("reads the wallet state without counting the window's load as activity", async () => {
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, async () => undefined);
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    await waitFor(() => expect(runtime.send).toHaveBeenCalledWith(expect.objectContaining({ type: "getState" })));
    const stateCalls = vi.mocked(runtime.send).mock.calls.filter(([message]) => message.type === "getState");
    for (const [message] of stateCalls) expect(message.payload).toEqual({ recordActivity: false });
  });
});

describe("ApprovalRoot outcome", () => {
  it("shows the signing error, not success, when resolveApproval fails", async () => {
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, async () => {
      throw new Error('Wallet "wallet-1" is locked. Unlock it to continue.');
    });
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign message" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/signing failed/i);
    expect(alert.textContent).toMatch(/locked/i);
    expect(screen.queryByText("Signed.")).toBeNull();
    // Nothing left to retry: the request is gone once it fails.
    expect(screen.queryByRole("button", { name: "Sign message" })).toBeNull();
  });

  it("disables Reject while signing is under way, and keeps the signed outcome", async () => {
    let finishSigning = () => {};
    const runtime = runtimeResolvingWith(
      SIGN_MESSAGE_REQUEST,
      () =>
        new Promise<void>((resolve) => {
          finishSigning = resolve;
        }),
    );
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign message" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Reject" }).hasAttribute("disabled")).toBe(true));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    finishSigning();

    expect(await screen.findByText("Signed.")).toBeTruthy();
    expect(vi.mocked(runtime.send).mock.calls.filter(([message]) => message.type === "resolveApproval")).toHaveLength(1);
  });

  it("shows Request rejected only once the reject goes through", async () => {
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, async () => undefined);
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

    expect(await screen.findByText("Request rejected.")).toBeTruthy();
  });

  it("shows the error, not Request rejected, when the reject fails", async () => {
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, async () => {
      throw new Error('Wallet "wallet-1" is locked. Unlock it to continue.');
    });
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

    expect(await screen.findByText(/is locked/)).toBeTruthy();
    expect(screen.queryByText("Request rejected.")).toBeNull();
  });

  it("leaves the outcome to an approval already under way when the reject is refused", async () => {
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, async () => {
      throw new Error('Approval request "req-2" is already being resolved.');
    });
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));

    await waitFor(() => expect(runtime.send).toHaveBeenCalledWith(expect.objectContaining({ type: "resolveApproval" })));
    await waitFor(() => expect(screen.queryByText("Request rejected.")).toBeNull());
    expect(screen.getByRole("button", { name: "Sign message" })).toBeTruthy();
  });

  it("shows success once resolveApproval succeeds", async () => {
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, async () => undefined);
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Sign message" }));

    expect(await screen.findByText("Signed.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the error when granting a connection fails", async () => {
    const runtime = runtimeResolvingWith(CONNECT_REQUEST, async () => {
      throw new Error("storage unavailable");
    });
    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Grant" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/couldn't connect: storage unavailable/i);
    expect(screen.queryByText("Grant approved.")).toBeNull();
  });
  it("shows an addToken request on its own screen and approves it", async () => {
    const resolve = vi.fn(async () => undefined);
    const runtime = runtimeResolvingWith(ADD_TOKEN_REQUEST, resolve);
    render(<ApprovalRoot armDelayMs={0} requestId="req-3" runtime={runtime} />);

    expect(await screen.findByText("TKN")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add token" }));

    expect(await screen.findByText("Token added.")).toBeTruthy();
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});

/**
 * Stands in for the background: `getState` reads `walletState`, which
 * `unlockWallet` and `importWallet` change as the real handlers would.
 */
function statefulRuntime(initial: WalletState, request: ApprovalRequest) {
  let walletState = initial;
  const send = vi.fn(async (message: { type: string; payload?: unknown }) => {
    switch (message.type) {
      case "getState":
        return walletState;
      case "getApproval":
        return request;
      case "getThemePreference":
        return { theme: "light" } satisfies ThemeSettings;
      case "unlockWallet":
        if ((message.payload as { password: string }).password !== "correct horse battery staple") {
          throw new Error("That password didn't work.");
        }
        walletState = UNLOCKED_STATE;
        return { unlockedWalletIds: ["wallet-1"] };
      case "importWallet":
        walletState = UNLOCKED_STATE;
        return WALLET_SUMMARY;
      case "downloadKeyfile":
        return { ok: true, filename: "wallet-arweave-keyfile.json" };
      case "resolveApproval":
        return undefined;
      default:
        throw new Error(`unexpected message ${message.type}`);
    }
  });
  return { runtime: fakeRuntime({ send: send as never }), send };
}

describe("ApprovalRoot: locked wallet", () => {
  const LOCKED_STATE: WalletState = { ...UNLOCKED_STATE, session: null };

  it("asks for the password before showing the request, then continues it", async () => {
    const { runtime, send } = statefulRuntime(LOCKED_STATE, SIGN_MESSAGE_REQUEST);
    render(<ApprovalRoot armDelayMs={0} requestId="req-2" runtime={runtime} />);

    expect(await screen.findByText("Unlock to review bazar.arweave.net's request")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign message" })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("Enter your password"), {
      target: { value: "correct horse battery staple" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    fireEvent.click(await screen.findByRole("button", { name: "Sign message" }));
    expect(await screen.findByText("Signed.")).toBeTruthy();
    expect(send).toHaveBeenCalledWith({
      type: "resolveApproval",
      payload: { requestId: "req-2", approved: true },
    });
  });

  it("stays on unlock with the error when the password is wrong", async () => {
    const { runtime } = statefulRuntime(LOCKED_STATE, CONNECT_REQUEST);
    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={runtime} />);

    fireEvent.change(await screen.findByPlaceholderText("Enter your password"), {
      target: { value: "wrong password" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));

    expect(await screen.findByText(/didn't work/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Grant" })).toBeNull();
  });

  it("asks for unlock when only a wallet other than the active one is unlocked", async () => {
    const otherUnlocked: WalletState = {
      ...UNLOCKED_STATE,
      session: { ...UNLOCKED_STATE.session!, unlockedWalletIds: ["wallet-2"] },
    };
    const { runtime } = statefulRuntime(otherUnlocked, CONNECT_REQUEST);
    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={runtime} />);

    expect(await screen.findByPlaceholderText("Enter your password")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Grant" })).toBeNull();
  });
});

describe("ApprovalRoot: no wallet yet", () => {
  const EMPTY_STATE: WalletState = { wallets: [], activeWalletId: null, session: null };

  it("runs onboarding in place, then shows the pending request", async () => {
    const { runtime } = statefulRuntime(EMPTY_STATE, CONNECT_REQUEST);
    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={runtime} />);

    fireEvent.click(await screen.findByRole("button", { name: "Create a wallet" }));
    fireEvent.change(screen.getByPlaceholderText("At least 12 characters"), {
      target: { value: "correct horse battery staple" },
    });
    fireEvent.change(screen.getByPlaceholderText("Re-enter your password"), {
      target: { value: "correct horse battery staple" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("Your wallet is ready");
    fireEvent.change(screen.getByLabelText("Backup options"), { target: { value: "later" } });
    fireEvent.click(screen.getByRole("button", { name: "Continue to wallet" }));

    fireEvent.click(await screen.findByRole("button", { name: "Grant" }));
    expect(await screen.findByText("Grant approved.")).toBeTruthy();
  });

  it("shows why instead of onboarding when the request is already gone", async () => {
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getApproval") throw new Error('No pending approval request with id "req-1".');
      if (message.type === "getState") return EMPTY_STATE;
      if (message.type === "getThemePreference") return { theme: "light" } satisfies ThemeSettings;
      throw new Error(`unexpected message ${message.type}`);
    });
    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={fakeRuntime({ send: send as never })} />);

    expect(await screen.findByText(/no pending approval request/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Create a wallet" })).toBeNull();
  });
});

describe("ApprovalRoot security phrase", () => {
  const PHRASE = { word: "willow" };

  function runtimeWith(state: WalletState) {
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getState") return state;
      if (message.type === "getApproval") return CONNECT_REQUEST;
      if (message.type === "getThemePreference") return { theme: "light" } satisfies ThemeSettings;
      if (message.type === "getSecurityPhrase") return PHRASE;
      return undefined;
    });
    return fakeRuntime({ send: send as never });
  }

  it("shows the phrase above a request", async () => {
    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={runtimeWith(UNLOCKED_STATE)} />);

    await waitFor(() => expect(screen.getByLabelText("Your anti-phishing phrase: willow")).toBeTruthy());
  });

  it("shows it once while locked, on the unlock screen", async () => {
    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={runtimeWith({ ...UNLOCKED_STATE, session: null })} />);

    await waitFor(() => expect(screen.getByPlaceholderText("Enter your password")).toBeTruthy());
    await waitFor(() => expect(screen.getAllByLabelText("Your anti-phishing phrase: willow")).toHaveLength(1));
  });
});

describe("ApprovalRoot: a device request the surface can't reach", () => {
  it("names the device instead of offering a panel", async () => {
    const request: ApprovalRequest = {
      ...CONNECT_REQUEST,
      device: {
        method: "ledger",
        device: null,
        address: "addr-1",
        publicKey: "pub",
        payloads: [],
        summaries: [],
        deadline: Date.now() + 60_000,
      },
    };
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getApproval") return request;
      if (message.type === "getState") return UNLOCKED_STATE;
      return null;
    });
    const keystoneOnly = fakeAppPlatform({
      hardwareWallets: { openConnectPage: vi.fn(), connectViews: {}, signPanels: { keystone: () => <p>keystone-panel</p> } },
    });

    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={fakeRuntime({ send: send as never })} />, keystoneOnly);

    expect(await screen.findByText("Gleam can't reach a Ledger from here.")).toBeTruthy();
    expect(screen.queryByText("keystone-panel")).toBeNull();
  });
  it("says an air-gapped wallet can't be reached from this window", async () => {
    const publicKey = bytesToBase64Url(new Uint8Array(512).fill(7));
    const request: ApprovalRequest = {
      ...CONNECT_REQUEST,
      device: {
        method: "keystone",
        device: { kind: "keystone", xfp: await airgapFingerprint(publicKey) },
        address: "addr-1",
        publicKey,
        payloads: [],
        summaries: [],
        deadline: Date.now() + 60_000,
      },
    };
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getApproval") return request;
      if (message.type === "getState") return UNLOCKED_STATE;
      return null;
    });
    const noPanels = fakeAppPlatform({ hardwareWallets: { openConnectPage: vi.fn(), connectViews: {}, signPanels: null } });

    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={fakeRuntime({ send: send as never })} />, noPanels);

    expect(await screen.findByText("You can't connect an air-gapped phone from this window.")).toBeTruthy();
  });
});

describe("ApprovalRoot reset", () => {
  it("clears the stored query cache once the wallets are reset", async () => {
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getState") return { wallets: [WALLET_SUMMARY], activeWalletId: "wallet-1", session: null };
      if (message.type === "getApproval") return CONNECT_REQUEST;
      if (message.type === "getThemePreference") return { theme: "light" } satisfies ThemeSettings;
      if (message.type === "resetAllWallets") return undefined;
      return null;
    });
    const queryCache = memoryQueryCache(new Map([["wallet-1", "{}"]]));

    render(<ApprovalRoot armDelayMs={0} requestId="req-1" runtime={fakeRuntime({ send: send as never })} />, fakeAppPlatform({ queryCache }));
    fireEvent.click(await screen.findByRole("button", { name: "Forgot password?" }));
    fireEvent.click(await screen.findByRole("button", { name: "Reset wallet" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, reset wallet" }));

    await waitFor(() => expect(queryCache.entries.size).toBe(0));
  });
});

describe("ApprovalRoot transfer review", () => {
  const RECIPIENT = "q".repeat(43);
  const TOKEN = "t".repeat(43);
  const ITEM_TRANSFER_REQUEST: ApprovalRequest = {
    requestId: "req-item",
    origin: "https://dapp.example",
    kind: "signDataItem",
    preview: {
      kind: "signDataItem",
      recipient: null,
      amount: null,
      fee: null,
      token: null,
      tokenDenomination: null,
      tokenTicker: null,
      decodedData: null,
      tags: [],
      payloadHash: "ab".repeat(32),
      items: [
        {
          decodedData: null,
          tags: [{ name: "Action", value: "Transfer" }],
          target: TOKEN,
          payloadHash: "cd".repeat(32),
          transfer: { token: TOKEN, recipient: RECIPIENT, amount: "3000000", tokenDenomination: 6, tokenTicker: "TOK" },
        },
      ],
    },
    createdAt: 0,
  };

  it("checks a data item transfer's recipient, and shows From and the balance after", async () => {
    const send = vi.fn(async (message: { type: string; payload: unknown }) => {
      if (message.type === "getApproval") return ITEM_TRANSFER_REQUEST;
      if (message.type === "getState") return UNLOCKED_STATE;
      if (message.type === "assessRecipient") return { firstTime: true, lookalikeOf: null };
      if (message.type === "getBalance") return "0";
      if (message.type === "getTokenBalances") {
        return [{ address: "addr-1", processId: TOKEN, ticker: "TOK", denomination: 6, name: "Tok", quantity: "10000000" }];
      }
      if (message.type === "getPendingTransfers") return [];
      throw new Error(`unexpected message ${message.type}`);
    });

    render(<ApprovalRoot armDelayMs={0} requestId="req-item" runtime={fakeRuntime({ send: send as never })} />);

    expect(await screen.findByText("Transfer request")).toBeTruthy();
    expect(send).toHaveBeenCalledWith({ type: "assessRecipient", payload: { walletId: "wallet-1", recipient: RECIPIENT } });
    expect(screen.getByText(/haven't sent to this address before/)).toBeTruthy();
    expect(screen.getByText("Main")).toBeTruthy();
    expect((await screen.findByText("Balance after")).nextElementSibling?.textContent).toBe("7 TOK");
    expect(screen.getByRole("button", { name: "Sign" }).className).not.toContain("bg-warning");
  });

  it("reads the balance after while the device reports offline", async () => {
    const send = vi.fn(async (message: { type: string }) => {
      if (message.type === "getApproval") return ITEM_TRANSFER_REQUEST;
      if (message.type === "getState") return UNLOCKED_STATE;
      if (message.type === "assessRecipient") return { firstTime: false, lookalikeOf: null };
      if (message.type === "getBalance") return "0";
      if (message.type === "getTokenBalances") {
        return [{ address: "addr-1", processId: TOKEN, ticker: "TOK", denomination: 6, name: "Tok", quantity: "10000000" }];
      }
      if (message.type === "getPendingTransfers") return [];
      throw new Error(`unexpected message ${message.type}`);
    });
    onlineManager.setOnline(false);
    try {
      render(<ApprovalRoot armDelayMs={0} requestId="req-item" runtime={fakeRuntime({ send: send as never })} />);
      expect((await screen.findByText("Balance after")).nextElementSibling?.textContent).toBe("7 TOK");
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("diffs the known address against the batch recipient flagged for it, not the first", async () => {
    // The known address shares its first chunk with the first recipient
    // and every later chunk with the flagged second one, so the chunk
    // marks in the warning say which recipient it was diffed against.
    const KNOWN = `WXYZ${"m".repeat(35)}1234`;
    const FIRST_RECIPIENT = `WXYZ${"q".repeat(39)}`;
    const FLAGGED_RECIPIENT = `WXYA${"m".repeat(35)}1234`;
    const BATCH_REQUEST: ApprovalRequest = {
      requestId: "req-batch",
      origin: "https://dapp.example",
      kind: "batchSignDataItem",
      preview: {
        kind: "batchSignDataItem",
        recipient: null,
        amount: null,
        fee: null,
        token: null,
        tokenDenomination: null,
        tokenTicker: null,
        decodedData: null,
        tags: [],
        payloadHash: "ab".repeat(32),
        items: [FIRST_RECIPIENT, FLAGGED_RECIPIENT].map((recipient) => ({
          decodedData: null,
          tags: [{ name: "Action", value: "Transfer" }],
          target: TOKEN,
          payloadHash: "cd".repeat(32),
          transfer: { token: TOKEN, recipient, amount: "3000000", tokenDenomination: 6, tokenTicker: "TOK" },
        })),
      },
      createdAt: 0,
    };
    const send = vi.fn(async (message: { type: string; payload: unknown }) => {
      if (message.type === "getApproval") return BATCH_REQUEST;
      if (message.type === "getState") return UNLOCKED_STATE;
      if (message.type === "assessRecipient") {
        const { recipient } = message.payload as { recipient: string };
        return recipient === FLAGGED_RECIPIENT
          ? { firstTime: true, lookalikeOf: KNOWN }
          : { firstTime: false, lookalikeOf: null };
      }
      if (message.type === "getBalance") return "0";
      if (message.type === "getTokenBalances") {
        return [{ address: "addr-1", processId: TOKEN, ticker: "TOK", denomination: 6, name: "Tok", quantity: "10000000" }];
      }
      if (message.type === "getPendingTransfers") return [];
      throw new Error(`unexpected message ${message.type}`);
    });

    render(<ApprovalRoot armDelayMs={0} requestId="req-batch" runtime={fakeRuntime({ send: send as never })} />);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/phishing attempt/);
    // The first chunk matches the first recipient but not the flagged
    // one: it is marked only when the diff runs against the flagged one.
    expect(within(alert).getByText("WXYZ").className).toContain("bg-positive/10");
    // The later chunks match the flagged recipient, so none is marked;
    // diffed against the first recipient every one of them would be.
    for (const chunk of within(alert).getAllByText("mmmm")) {
      expect(chunk.className).not.toContain("bg-positive/10");
    }
  });
});

describe("ApprovalRoot input arming", () => {
  it("ignores a click on the request until the window has shown it for a moment", async () => {
    const resolveApproval = vi.fn(async () => undefined);
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, resolveApproval);
    const { container } = render(<ApprovalRoot armDelayMs={150} requestId="req-2" runtime={runtime} />);

    const approve = await screen.findByRole("button", { name: "Sign message" });
    fireEvent.click(approve);
    expect(resolveApproval).not.toHaveBeenCalled();

    await waitFor(() => expect(container.querySelector('[data-input-armed="true"]')).toBeTruthy());
    fireEvent.click(approve);
    await waitFor(() => expect(resolveApproval).toHaveBeenCalledTimes(1));
  });

  it("stops accepting clicks when the window loses focus", async () => {
    const resolveApproval = vi.fn(async () => undefined);
    const runtime = runtimeResolvingWith(SIGN_MESSAGE_REQUEST, resolveApproval);
    const { container } = render(<ApprovalRoot armDelayMs={50} requestId="req-2" runtime={runtime} />);

    const approve = await screen.findByRole("button", { name: "Sign message" });
    await waitFor(() => expect(container.querySelector('[data-input-armed="true"]')).toBeTruthy());
    fireEvent.blur(window);
    expect(container.querySelector('[data-input-armed="false"]')).toBeTruthy();
    fireEvent.click(approve);
    expect(resolveApproval).not.toHaveBeenCalled();
  });
});
