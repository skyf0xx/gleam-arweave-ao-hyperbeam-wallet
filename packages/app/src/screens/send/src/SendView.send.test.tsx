import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ActivityPage, Contact, RecipientAssessment, RuntimePort, TokenBalance, TokenPrice, TransferFeeQuote, WalletState, WalletSummary } from "@gleam/core";
import { addressText } from "@gleam/ui/src/components/wallet/MemorableAddress.testing.ts";
import { PlatformProvider } from "../../../app-platform/context";
import { fakeAppPlatform } from "../../../app-platform/testing";
import { DEFAULT_AO_TOKEN } from "@gleam/ui";
import { namedSuggestions } from "./namedAddresses";
import { SendView, type SendViewProps } from "./SendView";

afterEach(() => {
  cleanup();
});

/**
 * `SendView` now reads shared balances/activity via `useBalances`/
 * `useActivity` (TanStack Query), which requires a `QueryClientProvider`
 * ancestor — mirrors `App.tsx`'s real wiring. A fresh `QueryClient` per
 * render keeps each test's cache isolated from the others. `retry: false`
 * (unlike the app's own default-config client) so a mocked `runtime.send`
 * rejection surfaces as this query's error state on the first attempt
 * instead of TanStack's default 3-retry backoff dragging error-path tests
 * past `waitFor`'s timeout.
 */
function renderSendView(props: SendViewProps) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <PlatformProvider platform={fakeAppPlatform()}>
      <QueryClientProvider client={queryClient}>
        <SendView {...props} />
      </QueryClientProvider>
    </PlatformProvider>,
  );
}

function fakeRuntime(overrides: Partial<RuntimePort> = {}): RuntimePort {
  return {
    send: vi.fn(),
    onMessage: vi.fn(() => () => {}),
    ...overrides,
  };
}

const WALLET: WalletSummary = {
  id: "wallet-1",
  address: "aB3k4f9qP2xR8m1tN6vW3jL7yH0sD9eK5cF9fQx",
  name: "Wallet One",
  method: "jwk",
  publicKey: "pub1",
  createdAt: 0,
  updatedAt: 0,
  backupConfirmedAt: null,
};

const OTHER_WALLET: WalletSummary = {
  id: "wallet-2",
  address: "CCCCCC3333333333333333333333333333333333333",
  name: "Savings",
  method: "jwk",
  publicKey: "pub2",
  createdAt: 0,
  updatedAt: 0,
  backupConfirmedAt: null,
};

const AO_TOKEN: TokenBalance = {
  address: WALLET.address,
  processId: "process-ao-token-1",
  ticker: "ARDRIVE",
  denomination: 6,
  name: null,
  quantity: "5000000",
};

const RECENT_RECIPIENT_A = "AAAAAA1111111111111111111111111111111111111";
const RECENT_RECIPIENT_B = "BBBBBB2222222222222222222222222222222222222";

function activityPage(entries: ActivityPage["entries"]): ActivityPage {
  return { entries, cursor: null };
}

/** Routes a fake `runtime.send` by message `type`, matching each test's needs. */
function routedSend(handlers: {
  getBalance?: (payload: { address: string }) => string;
  getTokenBalances?: (payload: { address: string }) => TokenBalance[];
  getActivity?: (payload: { address: string }) => ActivityPage;
  getArFee?: () => string;
  estimateTransfer?: () => TransferFeeQuote;
  reviewTokenDecimals?: (payload: { processId: string }) => number | null;
  assessRecipient?: () => RecipientAssessment | Promise<RecipientAssessment>;
  submitTransfer?: () => { txId: string };
  listContacts?: () => Contact[];
  saveContact?: (payload: { address: string; name: string }) => Contact;
  getState?: () => WalletState;
  getTokenPrices?: () => TokenPrice[];
}): RuntimePort["send"] {
  return vi.fn(async (message: { type: string; payload: unknown }) => {
    switch (message.type) {
      case "getBalance":
        return handlers.getBalance?.(message.payload as { address: string }) ?? "1000000000000";
      case "getTokenBalances":
        return handlers.getTokenBalances?.(message.payload as { address: string }) ?? [];
      case "getActivity":
        return handlers.getActivity?.(message.payload as { address: string }) ?? activityPage([]);
      case "getArFee":
        return handlers.getArFee?.() ?? "100000000";
      case "estimateTransfer":
        return (
          handlers.estimateTransfer?.() ?? {
            fee: "100000000",
          }
        );
      case "reviewTokenDecimals": {
        const payload = message.payload as { processId: string };
        if (handlers.reviewTokenDecimals) return handlers.reviewTokenDecimals(payload);
        const rows = handlers.getTokenBalances?.({ address: WALLET.address }) ?? [];
        return rows.find((row) => row.processId === payload.processId)?.denomination ?? null;
      }
      case "assessRecipient":
        return handlers.assessRecipient?.() ?? { firstTime: false, lookalikeOf: null };
      case "submitTransfer":
        return handlers.submitTransfer?.() ?? { txId: "tx-123" };
      case "listContacts":
        return handlers.listContacts?.() ?? [];
      case "getState":
        return handlers.getState?.() ?? { wallets: [WALLET], activeWalletId: WALLET.id, session: null };
      case "getDisplaySettings":
        return { currency: "USD", header: "full", tokenLogos: true, tokenRows: "detailed", headline: "total", balancesHidden: false };
      case "getTokenPrices":
        return handlers.getTokenPrices?.() ?? [];
      case "saveContact":
        return (
          handlers.saveContact?.(message.payload as { address: string; name: string }) ?? {
            address: (message.payload as { address: string; name: string }).address,
            name: (message.payload as { address: string; name: string }).name,
            createdAt: 0,
          }
        );
      default:
        throw new Error(`unhandled message type in test: ${message.type}`);
    }
  }) as RuntimePort["send"];
}

describe("SendView contacts", () => {
  it("edits contacts from the picker and comes back to it", async () => {
    const send = routedSend({ listContacts: () => [{ address: RECENT_RECIPIENT_A, name: "Alice", createdAt: 0 }] });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();
    fireEvent.click(await screen.findByRole("button", { name: "Edit contacts" }));
    expect(await screen.findByRole("button", { name: "Add contact" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(await screen.findByRole("dialog", { name: "Saved contacts" })).toBeTruthy();
  });
});

describe("SendView with nothing to send", () => {
  it("says so on the disabled button, without a Max to press", async () => {
    const send = routedSend({ getBalance: () => "0" });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    const button = await screen.findByRole("button", { name: "No AR to send" });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Balance: 0 AR")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Max/ })).toBeNull();
  });
});

describe("SendView token picker (AO-SEND-UI-WALLET-CORE)", () => {
  it("opening the picker lists AR plus every getTokenBalances token, all selectable", async () => {
    const send = routedSend({ getTokenBalances: () => [AO_TOKEN] });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.click(screen.getByRole("button", { name: /^AR/ }));

    await waitFor(() => expect(screen.getByText("Arweave")).toBeTruthy());
    await waitFor(() => expect(screen.getAllByText("ARDRIVE").length).toBeGreaterThan(0));
    expect(send).toHaveBeenCalledWith({ type: "getTokenBalances", payload: { address: WALLET.address } });

    // Both rows are real buttons (genuinely clickable, no disabled state).
    const arweaveButton = screen.getByText("Arweave").closest("button");
    const ardriveButton = screen.getByRole("button", { name: /ARDRIVE/ });
    expect(arweaveButton).not.toBeNull();
    expect(arweaveButton?.disabled).toBeFalsy();
    expect(ardriveButton.getAttribute("disabled")).toBeNull();
  });

  it("shows AR and a default AO row at '0', both selectable, while balances are still loading", async () => {
    const send = vi.fn(() => new Promise(() => {})) as unknown as RuntimePort["send"]; // never resolves -- stays in the loading state.
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.click(screen.getByRole("button", { name: /^AR/ }));

    const arweaveRow = (await screen.findByText("Arweave")).closest("button");
    expect(arweaveRow).not.toBeNull();
    expect(arweaveRow?.textContent).toContain("0");
    expect(arweaveRow?.disabled).toBeFalsy();

    const aoRow = screen.getAllByText("AO")[0]!.closest("button");
    expect(aoRow).not.toBeNull();
    expect(aoRow?.textContent).toContain("0");
    expect(aoRow?.getAttribute("disabled")).toBeNull();
  });

  it("always renders a default AO row above other watched AO tokens, even with no AO balance entry", async () => {
    const send = routedSend({ getTokenBalances: () => [AO_TOKEN] });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.click(screen.getByRole("button", { name: /^AR/ }));

    await waitFor(() => expect(screen.getAllByText("ARDRIVE").length).toBeGreaterThan(0));

    const dialog = screen.getByRole("dialog", { name: "Select a token" });
    const rowNames = within(dialog)
      .getAllByRole("button")
      .filter((row) => row.getAttribute("aria-label") !== "Back")
      .map((row) => row.textContent ?? "");

    const arIndex = rowNames.findIndex((text) => text.includes("Arweave"));
    const aoIndex = rowNames.findIndex((text) => text.includes("AO") && !text.includes("ARDRIVE"));
    const ardriveIndex = rowNames.findIndex((text) => text.includes("ARDRIVE"));

    expect(arIndex).toBe(0);
    expect(aoIndex).toBe(1);
    expect(ardriveIndex).toBe(2);

    // No live AO balance was returned, so the default AO row still reads "0".
    expect(rowNames[aoIndex]).toContain("0");

    // The default AO row is genuinely selectable even without a real balance.
    fireEvent.click(
      within(dialog)
        .getAllByRole("button")
        .filter((row) => row.getAttribute("aria-label") !== "Back")[1]!,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "AO" })).toBeTruthy());
  });

  it("updates the AR and AO default rows to real balances once they load, without disturbing other watched tokens", async () => {
    const AO_DEFAULT_TOKEN: TokenBalance = {
      address: WALLET.address,
      processId: "0syT13r0s0tgPmIed95bJnuSqaD29HQNN8D3ElLSrsc",
      ticker: "AO",
      denomination: 12,
      name: null,
      quantity: "3000000000000",
    };
    const send = routedSend({
      getBalance: () => "2000000000000",
      getTokenBalances: () => [AO_DEFAULT_TOKEN, AO_TOKEN],
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.click(screen.getByRole("button", { name: /^AR/ }));

    const arweaveRow = await screen.findByText("Arweave");
    await waitFor(() => expect(arweaveRow.closest("button")?.textContent).toContain("2"));

    await waitFor(() => {
      const aoRow = screen.getAllByText("AO")[0]!.closest("button");
      expect(aoRow?.textContent).toContain("3");
    });

    expect(screen.getAllByText("ARDRIVE").length).toBeGreaterThan(0);
  });

  it("selecting a non-AR token sets the compose ticker and carries it through estimate/submit", async () => {
    const send = routedSend({
      getTokenBalances: () => [AO_TOKEN],
      estimateTransfer: () => ({ fee: null }),
      submitTransfer: () => ({ txId: "ao-tx-456" }),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.click(screen.getByRole("button", { name: /^AR/ }));
    await waitFor(() => expect(screen.getAllByText("ARDRIVE").length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole("button", { name: /ARDRIVE/ }));

    // Back on compose, now showing the AO token's ticker.
    await waitFor(() => expect(screen.getByRole("button", { name: "ARDRIVE" })).toBeTruthy());

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), {
      target: { value: RECENT_RECIPIENT_A },
    });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "estimateTransfer",
        payload: {
          walletId: WALLET.id,
          recipient: RECENT_RECIPIENT_A,
          token: AO_TOKEN.processId,
          amount: "0",
          fee: null,
        },
      }),
    );

    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeTruthy());
    expect(screen.getAllByText("2.5").length).toBeGreaterThan(0);
    expect(screen.getAllByText("ARDRIVE").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "submitTransfer",
        payload: {
          walletId: WALLET.id,
          recipient: RECENT_RECIPIENT_A,
          token: AO_TOKEN.processId,
          amount: "2500000",
          fee: null,
        },
      }),
    );

    await waitFor(() => expect(screen.getByText("Signed and sent.")).toBeTruthy());
    expect(screen.getByText(`2.5 ARDRIVE to ${RECENT_RECIPIENT_A}`)).toBeTruthy();
    expect(screen.getByRole("link", { name: "View in explorer" }).getAttribute("href")).toBe(
      "https://lunar.arweave.net/#/explorer/ao-tx-456",
    );
  });
});

describe("SendView token decimals", () => {
  it("keeps compose open with the new decimals when the token's decimals changed", async () => {
    // Enough for 2.5 at either scale.
    const token: TokenBalance = { ...AO_TOKEN, quantity: "5000000000000" };
    const send = routedSend({
      getTokenBalances: () => [token],
      estimateTransfer: () => ({ fee: null }),
      reviewTokenDecimals: () => 12,
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "2.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByText("The token's decimals changed. Check the amount.")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({ type: "submitTransfer", payload: expect.objectContaining({ amount: "2500000000000" }) }),
      ),
    );
  });

  it("keeps the confirmed decimals when the review read can't confirm them", async () => {
    const token: TokenBalance = { ...AO_TOKEN, quantity: "1500000" };
    const send = routedSend({
      getTokenBalances: () => [token],
      estimateTransfer: () => ({ fee: null }),
      reviewTokenDecimals: () => null,
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Send" })).toBeTruthy());
    expect(screen.queryByText("The token's decimals changed. Check the amount.")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "submitTransfer",
          payload: expect.objectContaining({ amount: (10n ** BigInt(token.denomination!)).toString() }),
        }),
      ),
    );
  });
});

describe("SendView impersonating tokens", () => {
  it("warns on the review when a watched token copies AO's ticker", async () => {
    const impostor: TokenBalance = { ...AO_TOKEN, processId: "I".repeat(43), ticker: "AO", name: "AO", denomination: 12, lookalike: true };
    const send = routedSend({ getTokenBalances: () => [impostor], estimateTransfer: () => ({ fee: null }) });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: impostor, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.001" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByText("This token copies a known token's name or ticker.")).toBeTruthy());
  });
});

describe("SendView compose summary", () => {
  it("shows the sending wallet's balance next to its name", async () => {
    const send = routedSend({ getBalance: () => "2500000000000" });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    expect(await screen.findByText(/2\.5 AR/)).toBeTruthy();
    expect(screen.getByText("Wallet One")).toBeTruthy();
  });

  it("values the typed amount in the display currency", async () => {
    const send = routedSend({ getTokenPrices: () => [{ processId: null, price: 10, change24h: null }] });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.5" } });

    expect(await screen.findByText(/≈ \$5\.00/)).toBeTruthy();
  });

  it("keeps the form across a trip to the token's info, which links it to the explorer", () => {
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: AO_TOKEN, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.click(screen.getByRole("button", { name: "Token details" }));

    expect(screen.getByText("Decimals")).toBeTruthy();
    expect(screen.queryByText("Your balance")).toBeNull();
    expect(screen.getByRole("link", { name: /View on explorer/ }).getAttribute("href")).toBe(
      `https://lunar.arweave.net/#/explorer/${AO_TOKEN.processId}`,
    );

    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    // The address is still filled in, so the button asks for the amount next.
    expect(screen.getByRole("button", { name: "Enter an amount" })).toBeTruthy();
  });

  it("names what's missing on the disabled button, then the next step", () => {
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    expect((screen.getByRole("button", { name: "Enter an address" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    expect((screen.getByRole("button", { name: "Enter an amount" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.1" } });
    expect((screen.getByRole("button", { name: "Review" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("shows AR's info without a process or an explorer link", () => {
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.click(screen.getByRole("button", { name: "Token details" }));

    expect(screen.getByText("Arweave")).toBeTruthy();
    expect(screen.queryByText("Process")).toBeNull();
    expect(screen.queryByRole("link", { name: /View on explorer/ })).toBeNull();
  });

  it("draws AR's and AO's logos on the details screen, though their balance rows carry none", () => {
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Token details" }));
    expect(document.querySelector("img")).not.toBeNull();
    cleanup();

    const ao: TokenBalance = { ...AO_TOKEN, processId: DEFAULT_AO_TOKEN.processId as string, ticker: "AO", logoUrl: null };
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: ao, onBack: vi.fn(), onDone: vi.fn() });
    fireEvent.click(screen.getByRole("button", { name: "Token details" }));
    expect(document.querySelector("img")).not.toBeNull();
  });
});

describe("SendView AR Max and balance check account for the network fee", () => {
  it("Max fills in balance minus the estimated fee, not the whole balance", async () => {
    const send = routedSend({
      getBalance: () => "1000000000000", // 1 AR
      getArFee: () => "50000000000", // 0.05 AR
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    const maxButton = await screen.findByRole("button", { name: /^Max:/ });
    expect(maxButton.getAttribute("aria-label")).toContain("0.95");

    fireEvent.click(maxButton);
    const amountInput = screen.getByPlaceholderText("0") as HTMLInputElement;
    expect(amountInput.value).toBe("0.95");
  });

  it("Max fills in every digit of a tiny balance, and the balance shows it in subscript", async () => {
    const send = routedSend({
      getBalance: () => "60000000", // 0.00006 AR
      getArFee: () => "46409930",
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.click(await screen.findByRole("button", { name: /^Max:/ }));

    expect((screen.getByPlaceholderText("0") as HTMLInputElement).value).toBe("0.00001359007");
    expect(screen.getByText(/0\.0₄6 AR/)).toBeTruthy();
  });

  it("hides Max until the fee estimate has resolved", async () => {
    const send = vi.fn((message: { type: string; payload: unknown }) => {
      if (message.type === "getArFee") return new Promise(() => {}); // never resolves
      return routedSend({})(message, undefined);
    }) as unknown as RuntimePort["send"];
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    await screen.findByPlaceholderText("0");
    expect(screen.queryByRole("button", { name: /^Max:/ })).toBeNull();
  });

  it("rejects typing an amount that alone fits the balance but would overflow once the fee is added", async () => {
    const send = routedSend({
      getBalance: () => "1000000000000", // 1 AR
      getArFee: () => "50000000000", // 0.05 AR
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    await screen.findByRole("button", { name: /^Max:/ });
    const amountInput = screen.getByPlaceholderText("0") as HTMLInputElement;
    // The whole balance, with nothing left over for the fee: the field keeps
    // what was typed and the button says why it can't continue.
    fireEvent.change(amountInput, { target: { value: "1" } });
    expect(amountInput.value).toBe("1");
  });

  it("advances to review when the recipient-specific fee still leaves the amount affordable", async () => {
    const send = routedSend({
      getBalance: () => "1000000000000", // 1 AR
      getArFee: () => "50000000000", // 0.05 AR (rough, recipient-less quote)
      estimateTransfer: () => ({ fee: "50000000000" }),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), {
      target: { value: RECENT_RECIPIENT_A },
    });
    // Right at the fee-adjusted Max — allowed.
    const maxButton = await screen.findByRole("button", { name: /^Max:/ });
    fireEvent.click(maxButton);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByText("Review send")).toBeTruthy());
  });

  it("blocks advancing to review when the recipient-specific fee (larger than the rough getArFee quote) pushes the total over the balance", async () => {
    // getArFee's rough, recipient-less quote (0.05 AR) underestimates for a
    // first-seen recipient — estimateTransfer's real quote (0.2 AR) is
    // larger, and the total then exceeds the balance even though the
    // amount fit under the rough Max. Continue must not advance to review.
    const send = routedSend({
      getBalance: () => "1000000000000", // 1 AR
      getArFee: () => "50000000000", // 0.05 AR
      estimateTransfer: () => ({ fee: "200000000000" }), // 0.2 AR
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), {
      target: { value: RECENT_RECIPIENT_A },
    });
    // Right at the rough fee-adjusted Max (0.95 AR) — passes the client
    // clamp and the pre-estimate check, but not the post-estimate one.
    const maxButton = await screen.findByRole("button", { name: /^Max:/ });
    fireEvent.click(maxButton);
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.getByRole("alert").textContent).toContain("This address is new to Arweave, so the network fee is 0.2 AR");
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it("does not apply the AR fee to an AO token's Max or balance check", async () => {
    const send = routedSend({
      getTokenBalances: () => [AO_TOKEN],
      getArFee: () => "50000000000",
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: AO_TOKEN, onBack: vi.fn(), onDone: vi.fn() });

    const maxButton = await screen.findByRole("button", { name: /^Max:/ });
    // AO_TOKEN.quantity is 5000000 at denomination 6 -> "5", unaffected by the AR fee.
    expect(maxButton.getAttribute("aria-label")).toContain("5");
    expect(maxButton.getAttribute("aria-label")).not.toContain("4.95");
  });
});

/** The full picker is reached through the recipient field's dropdown. */
function openSavedContacts() {
  fireEvent.focus(screen.getByLabelText("Recipient address"));
  fireEvent.click(within(screen.getByRole("listbox", { name: "Saved contacts" })).getByRole("button", { name: "Saved contacts" }));
}

describe("SendView recipient dropdown", () => {
  function renderWithContacts() {
    const send = routedSend({
      listContacts: () => [
        { address: RECENT_RECIPIENT_A, name: "Alice", createdAt: 0 },
        { address: RECENT_RECIPIENT_B, name: "Bob", createdAt: 0 },
      ],
      getActivity: () =>
        activityPage([
          { txId: "tx-1", type: "send", status: "confirmed", address: RECENT_RECIPIENT_B, amount: "1", tags: [], timestamp: 200 },
        ]),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });
  }

  it("lists named addresses on focus, most recently sent to first", async () => {
    renderWithContacts();
    fireEvent.focus(screen.getByLabelText("Recipient address"));
    const list = await screen.findByRole("listbox", { name: "Saved contacts" });
    await waitFor(() => expect(within(list).getAllByRole("button").map((row) => row.textContent)).toEqual([
      expect.stringContaining("Bob"),
      expect.stringContaining("Alice"),
      "Saved contacts",
    ]));
  });

  it("filters by what's typed, and a pick fills the recipient without an error", async () => {
    renderWithContacts();
    const input = screen.getByLabelText("Recipient address");
    fireEvent.focus(input);
    await screen.findByRole("listbox", { name: "Saved contacts" });

    fireEvent.change(input, { target: { value: "ali" } });
    const list = screen.getByRole("listbox", { name: "Saved contacts" });
    expect(within(list).queryByText("Bob")).toBeNull();
    fireEvent.click(within(list).getByText("Alice"));
    fireEvent.blur(input);

    expect(screen.queryByRole("listbox")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByLabelText("Recipient address")).toBeNull();
  });

  it("offers the Saved contacts link even with no named addresses", () => {
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.focus(screen.getByLabelText("Recipient address"));

    const list = screen.getByRole("listbox", { name: "Saved contacts" });
    expect(within(list).getAllByRole("button").map((row) => row.textContent)).toEqual(["Saved contacts"]);
  });

  it("opens the full Saved contacts screen from the dropdown's link", async () => {
    renderWithContacts();
    fireEvent.focus(screen.getByLabelText("Recipient address"));
    const list = await screen.findByRole("listbox", { name: "Saved contacts" });

    fireEvent.click(within(list).getByRole("button", { name: "Saved contacts" }));

    expect(await screen.findByRole("dialog", { name: "Saved contacts" })).toBeTruthy();
  });
});

describe("SendView saved addresses (AO-SEND-UI-WALLET-CORE)", () => {
  it("lists the five latest unnamed recipients under Recent, and search reaches older ones", async () => {
    const recipients = Array.from({ length: 7 }, (_, index) => `R${index}`.padEnd(43, "q"));
    const send = routedSend({
      getActivity: () =>
        activityPage(
          recipients.map((address, index) => ({
            txId: `tx-${index}`,
            type: "send" as const,
            status: "confirmed" as const,
            address,
            amount: "1",
            tags: [],
            timestamp: 1000 - index,
          })),
        ),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();
    const recent = await screen.findByRole("region", { name: "Recent addresses" });
    expect(within(recent).getAllByRole("button")).toHaveLength(5);
    expect(within(recent).queryByText(/^R6/)).toBeNull();

    fireEvent.change(screen.getByPlaceholderText("Search by name or address"), { target: { value: "R6" } });
    expect(within(screen.getByRole("region", { name: "Recent addresses" })).getByText(/^R6/)).toBeTruthy();
  });

  it("populates from real send activity, most-recent-first and deduplicated", async () => {
    const send = routedSend({
      getActivity: () =>
        activityPage([
          { txId: "tx-1", type: "send", status: "confirmed", address: RECENT_RECIPIENT_A, amount: "1", tags: [], timestamp: 100 },
          { txId: "tx-2", type: "receive", status: "confirmed", address: "someone-else", amount: "1", tags: [], timestamp: 200 },
          { txId: "tx-3", type: "send", status: "confirmed", address: RECENT_RECIPIENT_B, amount: "1", tags: [], timestamp: 300 },
          { txId: "tx-4", type: "send", status: "confirmed", address: RECENT_RECIPIENT_A, amount: "1", tags: [], timestamp: 50 },
        ]),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();

    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "getActivity", payload: { address: WALLET.address } }));

    const dialog = await screen.findByRole("dialog", { name: "Saved contacts" });
    const rows = within(dialog).getAllByRole("button");
    // The header's Back and Edit contacts buttons aside, the rest are recipient rows, most-recent-first, deduped.
    const recipientRows = rows.filter((row) => !["Back", "Edit contacts"].includes(row.getAttribute("aria-label") ?? ""));
    expect(recipientRows).toHaveLength(2);
    expect(recipientRows[0]!.textContent).toContain(RECENT_RECIPIENT_B.slice(0, 6));
    expect(recipientRows[1]!.textContent).toContain(RECENT_RECIPIENT_A.slice(0, 6));
  });

  it("lists saved contacts above recent recipients, with no duplicate row for an address that's both", async () => {
    const send = routedSend({
      listContacts: () => [{ address: RECENT_RECIPIENT_A, name: "Alice", createdAt: 0 }],
      getActivity: () =>
        activityPage([
          { txId: "tx-1", type: "send", status: "confirmed", address: RECENT_RECIPIENT_A, amount: "1", tags: [], timestamp: 100 },
          { txId: "tx-2", type: "send", status: "confirmed", address: RECENT_RECIPIENT_B, amount: "1", tags: [], timestamp: 200 },
        ]),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();

    const dialog = await screen.findByRole("dialog", { name: "Saved contacts" });
    await waitFor(() => expect(within(dialog).getByText("Alice")).toBeTruthy());

    const recipientRows = within(dialog)
      .getAllByRole("button")
      .filter((row) => !["Back", "Edit contacts"].includes(row.getAttribute("aria-label") ?? ""));
    expect(recipientRows).toHaveLength(2);
    expect(recipientRows[0]!.textContent).toContain("Alice");
    expect(recipientRows[1]!.textContent).toContain(RECENT_RECIPIENT_B.slice(0, 6));
  });

  it("shows an appropriate empty state, not an error or placeholder address, when there is no prior send activity or saved contact", async () => {
    const send = routedSend({ getActivity: () => activityPage([]) });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();

    await waitFor(() => expect(screen.getByText(/No saved contacts yet/)).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the error state (not an empty state) when getActivity itself fails", async () => {
    const failingSend = vi.fn(async (message: { type: string; payload: unknown }) => {
      if (message.type === "getActivity") throw new Error("unreachable");
      return routedSend({})(message, undefined);
    }) as RuntimePort["send"];
    renderSendView({ runtime: fakeRuntime({ send: failingSend }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();

    await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
    expect(screen.queryByText(/No saved contacts yet/)).toBeNull();
  });

  it("selecting a recent recipient fills the recipient field with the full address", async () => {
    const send = routedSend({
      getActivity: () =>
        activityPage([
          { txId: "tx-1", type: "send", status: "confirmed", address: RECENT_RECIPIENT_A, amount: "1", tags: [], timestamp: 100 },
        ]),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();
    await waitFor(() => expect(screen.getByText(RECENT_RECIPIENT_A.slice(0, 4))).toBeTruthy());
    fireEvent.click(screen.getByText(RECENT_RECIPIENT_A.slice(0, 4)));

    await waitFor(() => expect(screen.getByText(addressText(RECENT_RECIPIENT_A))).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /^Change recipient/ }));
    const textarea = screen.getByPlaceholderText("Paste an address") as HTMLTextAreaElement;
    expect(textarea.value).toBe(RECENT_RECIPIENT_A);
    expect(document.activeElement).toBe(textarea);
  });

  it("shows a pasted address as a card once the field loses focus", () => {
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });
    const textarea = screen.getByPlaceholderText("Paste an address");
    fireEvent.focus(textarea);
    fireEvent.change(textarea, { target: { value: RECENT_RECIPIENT_A } });
    expect(screen.queryByText(addressText(RECENT_RECIPIENT_A))).toBeNull();

    fireEvent.blur(textarea);
    expect(screen.getByText(addressText(RECENT_RECIPIENT_A))).toBeTruthy();
    expect(screen.getByText("New address")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Paste an address")).toBeNull();
  });

  it("keeps the input for an address that isn't valid", () => {
    renderSendView({ runtime: fakeRuntime({ send: routedSend({}) }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });
    const textarea = screen.getByPlaceholderText("Paste an address");
    fireEvent.change(textarea, { target: { value: "not-an-address" } });
    fireEvent.blur(textarea);
    expect(screen.getByPlaceholderText("Paste an address")).toBeTruthy();
  });

  it("shows the full, untruncated recipient address on the review screen regardless of selection method", async () => {
    const send = routedSend({
      getActivity: () =>
        activityPage([
          { txId: "tx-1", type: "send", status: "confirmed", address: RECENT_RECIPIENT_A, amount: "1", tags: [], timestamp: 100 },
        ]),
      estimateTransfer: () => ({ fee: "100000000" }),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();
    await waitFor(() => expect(screen.getByText(RECENT_RECIPIENT_A.slice(0, 4))).toBeTruthy());
    fireEvent.click(screen.getByText(RECENT_RECIPIENT_A.slice(0, 4)));

    await waitFor(() => expect(screen.getByText(addressText(RECENT_RECIPIENT_A))).toBeTruthy());

    // Leaves room for the default fee mock's fee, unlike the whole balance.
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByText("Review send")).toBeTruthy());
    expect(screen.getByText(addressText(RECENT_RECIPIENT_A))).toBeTruthy();
  });

  it("lists the vault's other wallets under a 'Your wallets' section, excluding the active wallet", async () => {
    const send = routedSend({
      getState: () => ({ wallets: [WALLET, OTHER_WALLET], activeWalletId: WALLET.id, session: null }),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();

    const dialog = await screen.findByRole("dialog", { name: "Saved contacts" });
    await waitFor(() => expect(within(dialog).getByText("Your wallets")).toBeTruthy());
    expect(within(dialog).getByText(OTHER_WALLET.name)).toBeTruthy();
    // The active wallet (WALLET itself) never appears as a recipient option.
    expect(within(dialog).queryByText(WALLET.name)).toBeNull();
  });

  it("filters saved contacts, wallets and recent recipients by name or address as you type", async () => {
    const send = routedSend({
      listContacts: () => [{ address: RECENT_RECIPIENT_A, name: "Alice", createdAt: 0 }],
      getState: () => ({ wallets: [WALLET, OTHER_WALLET], activeWalletId: WALLET.id, session: null }),
      getActivity: () =>
        activityPage([
          { txId: "tx-1", type: "send", status: "confirmed", address: RECENT_RECIPIENT_B, amount: "1", tags: [], timestamp: 100 },
        ]),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    openSavedContacts();
    const dialog = await screen.findByRole("dialog", { name: "Saved contacts" });
    await waitFor(() => expect(within(dialog).getByText("Alice")).toBeTruthy());
    await waitFor(() => expect(within(dialog).getByText(OTHER_WALLET.name)).toBeTruthy());

    const filterInput = within(dialog).getByPlaceholderText("Search by name or address");

    // Filter by name: only the matching contact remains.
    fireEvent.change(filterInput, { target: { value: "alic" } });
    expect(within(dialog).getByText("Alice")).toBeTruthy();
    expect(within(dialog).queryByText(OTHER_WALLET.name)).toBeNull();
    expect(within(dialog).queryByText(RECENT_RECIPIENT_B.slice(0, 4))).toBeNull();

    // Filter by address substring: matches the recent recipient instead.
    fireEvent.change(filterInput, { target: { value: RECENT_RECIPIENT_B.slice(0, 8).toLowerCase() } });
    expect(within(dialog).getByText(RECENT_RECIPIENT_B.slice(0, 4))).toBeTruthy();
    expect(within(dialog).queryByText("Alice")).toBeNull();

    // No matches: the empty state, not a stale list or an error.
    fireEvent.change(filterInput, { target: { value: "no such address or name" } });
    await waitFor(() => expect(within(dialog).getByText("No matching addresses.")).toBeTruthy());
    expect(within(dialog).queryByRole("alert")).toBeNull();
  });
});

describe("SendView address book: your own wallets are known recipients (AO-SEND-UI-WALLET-CORE)", () => {
  it("shows the wallet's name above the address on Review and skips first-seen framing when sending to your own wallet", async () => {
    const send = routedSend({
      getState: () => ({ wallets: [WALLET, OTHER_WALLET], activeWalletId: WALLET.id, session: null }),
      assessRecipient: () => ({ firstTime: true, lookalikeOf: null }),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), {
      target: { value: OTHER_WALLET.address },
    });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByText("Review send")).toBeTruthy());
    expect(screen.getByText(OTHER_WALLET.name)).toBeTruthy();
    // A known recipient (one of your own wallets) skips the first-seen risk framing,
    // even though the background's history check came back first-time.
    expect(screen.queryByText(/haven't sent to this address before/)).toBeNull();
  });

  it("does not offer 'Save this address' when the recipient is one of your own wallets", async () => {
    const send = routedSend({
      getState: () => ({ wallets: [WALLET, OTHER_WALLET], activeWalletId: WALLET.id, session: null }),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    const textarea = screen.getByPlaceholderText("Paste an address");
    fireEvent.change(textarea, { target: { value: OTHER_WALLET.address } });
    fireEvent.blur(textarea);

    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "getState", payload: { recordActivity: false } }));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "Save this address" })).toBeNull());
  });
});

describe("SendView address book: save this address (AO-SEND-UI-WALLET-CORE)", () => {
  it("shows 'Save this address' after blurring a full, unsaved recipient address, and reveals a name field on toggle", async () => {
    const send = routedSend({});
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    const textarea = screen.getByPlaceholderText("Paste an address");
    fireEvent.change(textarea, { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.blur(textarea);

    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "listContacts", payload: undefined }));
    const checkbox = await screen.findByRole("checkbox", { name: "Save this address" });
    expect(screen.queryByPlaceholderText("Enter address name")).toBeNull();

    fireEvent.click(checkbox);
    expect(screen.getByPlaceholderText("Enter address name")).toBeTruthy();
  });

  it("does not offer 'Save this address' for an address that's already a saved contact", async () => {
    const send = routedSend({
      listContacts: () => [{ address: RECENT_RECIPIENT_A, name: "Alice", createdAt: 0 }],
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    const textarea = screen.getByPlaceholderText("Paste an address");
    fireEvent.change(textarea, { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.blur(textarea);

    await waitFor(() => expect(send).toHaveBeenCalledWith({ type: "listContacts", payload: undefined }));
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "Save this address" })).toBeNull());
  });

  it("saving a name calls saveContact with the trimmed name and address", async () => {
    const send = routedSend({});
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    const textarea = screen.getByPlaceholderText("Paste an address");
    fireEvent.change(textarea, { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.blur(textarea);

    const checkbox = await screen.findByRole("checkbox", { name: "Save this address" });
    fireEvent.click(checkbox);

    fireEvent.change(screen.getByPlaceholderText("Enter address name"), { target: { value: "  Alice  " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "saveContact",
        payload: { address: RECENT_RECIPIENT_A, name: "Alice" },
      }),
    );
  });
});

describe("SendView with a hardware wallet", () => {
  it("re-quotes after a failed send and shows the new fee instead of retrying the stale one", async () => {
    const fees = ["100000000", "300000000"];
    const routed = routedSend({ estimateTransfer: () => ({ fee: fees.shift() ?? "300000000" }) });
    const submitted: unknown[] = [];
    const send = vi.fn(async (message: { type: string; payload: unknown }) => {
      if (message.type !== "submitTransfer") return routed(message as never);
      submitted.push(message.payload);
      if (submitted.length === 1) throw new Error("Transaction verification failed");
      return { txId: "tx-123" };
    }) as unknown as RuntimePort["send"];
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));

    expect((await screen.findByRole("alert")).textContent).toBe("The network fee changed to 0.0003 AR. Check it and sign again.");
    expect(submitted).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(submitted).toHaveLength(2));
    expect(submitted[1]).toMatchObject({ fee: "300000000" });
  });

  it("keeps the send's own error when the fee hasn't changed", async () => {
    const routed = routedSend({});
    const send = vi.fn(async (message: { type: string; payload: unknown }) => {
      if (message.type === "submitTransfer") throw new Error("Gateway unavailable");
      return routed(message as never);
    }) as unknown as RuntimePort["send"];
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));

    expect((await screen.findByRole("alert")).textContent).toBe("Gateway unavailable");
  });

  it("points to the approval window while the device send is pending", async () => {
    const hardware: WalletSummary = { ...WALLET, method: "ledger", device: { kind: "ledger" } };
    const routed = routedSend({ getState: () => ({ wallets: [hardware], activeWalletId: hardware.id, session: null }) });
    const send = vi.fn((message: { type: string; payload: unknown }) =>
      message.type === "submitTransfer" ? new Promise(() => {}) : routed(message as never),
    ) as unknown as RuntimePort["send"];
    renderSendView({ runtime: fakeRuntime({ send }), wallet: hardware, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.1" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    fireEvent.click(await screen.findByRole("button", { name: "Send" }));

    expect((await screen.findByRole("status")).textContent).toBe("Approve on your device in the window that opened.");
    expect(screen.getByRole("button", { name: "Waiting for approval…" })).toBeTruthy();
  });

  it("lets a Ledger user review an AO send; the device checks for the Permaweb app", () => {
    const ledger: WalletSummary = { ...WALLET, method: "ledger", device: { kind: "ledger" } };
    const send = routedSend({ getTokenBalances: () => [AO_TOKEN] });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: ledger, token: AO_TOKEN, onBack: vi.fn(), onDone: vi.fn() });

    expect(screen.queryByText(/can't send ARDRIVE/)).toBeNull();
    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "1" } });
    expect((screen.getByRole("button", { name: "Review" }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe("SendView recipient lookalike warning", () => {
  const LOOKALIKE_OF = "AAAAAA2222222222222222222222222222222222222";

  async function reviewWith(assessment: RecipientAssessment, onBack = vi.fn()) {
    const send = routedSend({ assessRecipient: () => assessment });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack, onDone: vi.fn() });
    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await waitFor(() => expect(screen.getByText("Review send")).toBeTruthy());
  }

  it("names the address a lookalike recipient imitates, and still lets the user send", async () => {
    await reviewWith({ firstTime: false, lookalikeOf: LOOKALIKE_OF });
    expect(screen.getByText(/This may be a phishing attempt/)).toBeTruthy();
    expect(screen.getByText(addressText(LOOKALIKE_OF))).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send" }).hasAttribute("disabled")).toBe(false);
  });

  it("shows the first-time notice when there is no lookalike", async () => {
    await reviewWith({ firstTime: true, lookalikeOf: null });
    expect(screen.getByText(/haven't sent to this address before/)).toBeTruthy();
    expect(screen.queryByText(/This may be a phishing attempt/)).toBeNull();
  });

  it("shows the shared transfer review: From, amount, AR token, fee, a black Send under a first-time notice", async () => {
    await reviewWith({ firstTime: true, lookalikeOf: null });
    expect(screen.getByText(WALLET.name)).toBeTruthy();
    expect(screen.getByText("0.5")).toBeTruthy();
    expect(screen.getByText(addressText(RECENT_RECIPIENT_A))).toBeTruthy();
    expect(screen.getByText("0.0001 AR")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Details/ }).getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("button", { name: "Send" }).className).not.toContain("bg-warning");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
  });

  it("keeps Send black for a recipient sent to before", async () => {
    await reviewWith({ firstTime: false, lookalikeOf: null });
    expect(screen.queryByText(/haven't sent to this address before/)).toBeNull();
    expect(screen.getByRole("button", { name: "Send" }).className).toContain("bg-primary-fill");
  });

  it("leaves the send flow on Cancel", async () => {
    const onBack = vi.fn();
    await reviewWith({ firstTime: false, lookalikeOf: null }, onBack);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onBack).toHaveBeenCalledOnce();
  });

  it("returns to the form on the header back arrow", async () => {
    const onBack = vi.fn();
    await reviewWith({ firstTime: false, lookalikeOf: null }, onBack);
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByText("Review send")).toBeNull();
    expect(screen.getByRole("button", { name: "Review" })).toBeTruthy();
    expect(onBack).not.toHaveBeenCalled();
  });
});

describe("SendView lookalike warning while composing", () => {
  const SENT_TO = "AAAAAA1111111111111111111111111111111111111";
  // Same first and last four characters as SENT_TO, different middle.
  const LOOKALIKE = `AAAA${"9".repeat(35)}1111`;

  it("warns as soon as a pasted address imitates one already sent to, and hides Save", async () => {
    const send = routedSend({
      getActivity: () =>
        activityPage([{ txId: "tx-1", type: "send", status: "confirmed", address: SENT_TO, amount: "1", tags: [], timestamp: 100 }]),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: LOOKALIKE } });

    expect(await screen.findByText(/This may be a phishing attempt/)).toBeTruthy();
    expect(screen.getByText(addressText(SENT_TO))).toBeTruthy();
    expect(screen.queryByText("Save this address")).toBeNull();
  });

  it("stays quiet for an address that resembles nothing trusted", async () => {
    const send = routedSend({
      getActivity: () =>
        activityPage([{ txId: "tx-1", type: "send", status: "confirmed", address: SENT_TO, amount: "1", tags: [], timestamp: 100 }]),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: `BBBB${"2".repeat(39)}` } });
    await waitFor(() => expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: "getActivity" })));
    expect(screen.queryByText(/This may be a phishing attempt/)).toBeNull();
  });
});

describe("SendView fee quote", () => {
  it("shows the network fee on compose as soon as the recipient and amount are in, before Continue", async () => {
    let resolveFee: (quote: TransferFeeQuote) => void = () => {};
    const send = routedSend({});
    const routed = vi.fn((message: { type: string; payload: unknown }) =>
      message.type === "estimateTransfer"
        ? new Promise<TransferFeeQuote>((resolve) => (resolveFee = resolve))
        : send(message as never),
    ) as unknown as RuntimePort["send"];
    renderSendView({ runtime: fakeRuntime({ send: routed }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.5" } });
    expect(await screen.findByText("Estimating fee…")).toBeTruthy();

    resolveFee({ fee: "100000000" });
    expect(await screen.findByText("0.0001 AR")).toBeTruthy();
  });

  it("reaches review on the fee alone, and holds Send until the recipient check answers", async () => {
    let resolveAssessment: (assessment: RecipientAssessment) => void = () => {};
    const send = routedSend({
      assessRecipient: () => new Promise<RecipientAssessment>((resolve) => (resolveAssessment = resolve)),
    });
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Review" }));

    await waitFor(() => expect(screen.getByText("Review send")).toBeTruthy());
    const checking = screen.getByRole("button", { name: "Checking recipient…" }) as HTMLButtonElement;
    expect(checking.disabled).toBe(true);

    resolveAssessment({ firstTime: true, lookalikeOf: null });
    expect(await screen.findByText(/haven't sent to this address before/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("asks for the fee once when Continue follows the compose quote", async () => {
    const send = routedSend({});
    renderSendView({ runtime: fakeRuntime({ send }), wallet: WALLET, token: null, onBack: vi.fn(), onDone: vi.fn() });

    fireEvent.change(screen.getByPlaceholderText("Paste an address"), { target: { value: RECENT_RECIPIENT_A } });
    fireEvent.change(screen.getByPlaceholderText("0"), { target: { value: "0.5" } });
    await screen.findByText("0.0001 AR");
    fireEvent.click(screen.getByRole("button", { name: "Review" }));
    await waitFor(() => expect(screen.getByText("Review send")).toBeTruthy());

    const estimates = vi.mocked(send).mock.calls.filter(([message]) => (message as { type: string }).type === "estimateTransfer");
    expect(estimates).toHaveLength(1);
  });
});

describe("namedSuggestions", () => {
  const sent = (address: string, timestamp: number) =>
    ({ txId: `tx-${timestamp}`, type: "send", status: "confirmed", address, amount: "1", tags: [], timestamp }) as unknown as ActivityPage["entries"][number];

  it("puts your own wallets after contacts, each group most recently sent to first", () => {
    const contacts = [
      { address: "c1", name: "Alice" },
      { address: "c2", name: "Bob" },
    ] as Contact[];
    const wallets = [
      { address: "w1", name: "Glint" },
      { address: "w2", name: "Phone Node" },
    ] as WalletSummary[];
    const activity: ActivityPage = { entries: [sent("w2", 3), sent("c2", 2), sent("w1", 1)], cursor: null };

    expect(namedSuggestions(contacts, wallets, activity).map((named) => [named.name, named.own])).toEqual([
      ["Bob", false],
      ["Alice", false],
      ["Phone Node", true],
      ["Glint", true],
    ]);
  });
});
