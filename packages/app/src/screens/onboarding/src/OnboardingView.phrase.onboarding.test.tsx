import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { RuntimePort } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform as render } from "../../../app-platform/testing";
import { KeyWorkerError } from "./run-key-worker";
import { OnboardingView } from "./OnboardingView";

// The two derivations run in Web Workers, which jsdom lacks.
const derivePhraseKey = vi.fn();
const deriveStandardSeedKey = vi.fn();
vi.mock("./phrase-key", () => ({ derivePhraseKey: (...args: unknown[]) => derivePhraseKey(...args) }));
vi.mock("./standard-seed-key", () => ({ deriveStandardSeedKey: (...args: unknown[]) => deriveStandardSeedKey(...args) }));

afterEach(cleanup);

const PHRASE = "legal winner thank year wave sausage worth useful legal winner thank yellow";
const keyfile = (modulus: string) => ({
  kty: "RSA",
  e: "AQAB",
  n: modulus.repeat(683),
  d: "d".repeat(10),
  p: "p".repeat(10),
  q: "q".repeat(10),
  dp: "d".repeat(10),
  dq: "d".repeat(10),
  qi: "q".repeat(10),
});
const CLASSIC_JWK = keyfile("w");
const STANDARD_JWK = keyfile("x");
const ACCOUNT_JWK = keyfile("z");
const addressOf = async (jwk: { n: string }) => (await import("@gleam/core/src/keys/jwk.ts")).deriveAddress(jwk as never);
const PASSWORD = "correct horse battery staple";

function runtime(): RuntimePort & { send: ReturnType<typeof vi.fn> } {
  return {
    onMessage: vi.fn(() => () => {}),
    send: vi.fn(async (message: { type: string }) => {
      if (message.type === "getBalance") return "0";
      if (message.type === "getTokenBalances") return [];
      if (message.type === "getActivity") return { entries: [], cursor: null };
      if (message.type === "importWallet") return { id: "w1", name: "Jade", address: "addr" };
      return null;
    }),
  } as never;
}

async function enterPhrase() {
  fireEvent.click(screen.getByRole("button", { name: "Import a wallet" }));
  fireEvent.click(screen.getByRole("button", { name: "Recovery phrase" }));
  fireEvent.paste(screen.getByRole("textbox", { name: /^Word 1 of/ }), { clipboardData: { getData: () => PHRASE } });
  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("Confirm your wallet");
}

describe("OnboardingView: import a phrase under either standard", () => {
  it("imports the chosen standard's wallet and records its scheme and account number", async () => {
    derivePhraseKey.mockResolvedValue(CLASSIC_JWK);
    deriveStandardSeedKey.mockResolvedValue(STANDARD_JWK);
    const rt = runtime();
    render(<OnboardingView runtime={rt} mode="add-wallet" onComplete={vi.fn()} />, fakeAppPlatform());

    await enterPhrase();
    await screen.findByText("Recommended");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const seed = await addressOf(STANDARD_JWK);
    await waitFor(() =>
      expect(rt.send).toHaveBeenCalledWith({
        type: "importWallet",
        payload: {
          jwk: STANDARD_JWK,
          name: expect.any(String),
          password: PASSWORD,
          source: { scheme: "standard-seeds", account: 0, seed },
        },
      }),
    );
  });

  it("imports another Standard Seeds account tied to the phrase's account 1, and Back keeps the number", async () => {
    derivePhraseKey.mockResolvedValue(CLASSIC_JWK);
    deriveStandardSeedKey.mockImplementation(async ({ walletNumber }: { walletNumber: number }) =>
      walletNumber === 0 ? STANDARD_JWK : ACCOUNT_JWK,
    );
    const rt = runtime();
    render(<OnboardingView runtime={rt} mode="add-wallet" onComplete={vi.fn()} />, fakeAppPlatform());

    await enterPhrase();
    fireEvent.click(await screen.findByRole("button", { name: /Account 1\s*Default/ }));
    fireEvent.change(screen.getByLabelText("Account"), { target: { value: "3" } });
    const continueButton = () => screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
    await waitFor(() => expect(continueButton().disabled).toBe(false));
    fireEvent.click(continueButton());
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByLabelText("Account") as HTMLInputElement).value).toBe("3");
    await waitFor(() => expect(continueButton().disabled).toBe(false));
    fireEvent.click(continueButton());
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    const seed = await addressOf(STANDARD_JWK);
    await waitFor(() =>
      expect(rt.send).toHaveBeenCalledWith({
        type: "importWallet",
        payload: {
          jwk: ACCOUNT_JWK,
          name: expect.any(String),
          password: PASSWORD,
          source: { scheme: "standard-seeds", account: 2, seed },
        },
      }),
    );
  });

  it("imports the classic wallet when it is picked, and Back from the password returns to the choice", async () => {
    derivePhraseKey.mockResolvedValue(CLASSIC_JWK);
    deriveStandardSeedKey.mockResolvedValue(STANDARD_JWK);
    const rt = runtime();
    render(<OnboardingView runtime={rt} mode="add-wallet" onComplete={vi.fn()} />, fakeAppPlatform());

    await enterPhrase();
    await screen.findByText("Recommended");
    fireEvent.click(screen.getByRole("radio", { name: /Arweave classic/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Confirm your wallet")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() =>
      expect(rt.send).toHaveBeenCalledWith({
        type: "importWallet",
        payload: expect.objectContaining({ jwk: CLASSIC_JWK, source: { scheme: "classic", account: 0 } }),
      }),
    );
  });

  it("imports the classic wallet when the phrase has no Standard Seeds key", async () => {
    derivePhraseKey.mockResolvedValue(CLASSIC_JWK);
    deriveStandardSeedKey.mockRejectedValue(new KeyWorkerError("Wallet 0 is invalid", true));
    const rt = runtime();
    render(<OnboardingView runtime={rt} mode="add-wallet" onComplete={vi.fn()} />, fakeAppPlatform());

    await enterPhrase();
    expect(screen.getByRole("alert").textContent).toBe("This phrase is invalid. Confirm and try again");
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    fireEvent.change(screen.getByPlaceholderText("Enter your password"), { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));

    await waitFor(() =>
      expect(rt.send).toHaveBeenCalledWith({
        type: "importWallet",
        payload: expect.objectContaining({ jwk: CLASSIC_JWK, source: { scheme: "classic", account: 0 } }),
      }),
    );
  });
});
