import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { RuntimePort, WalletSummary } from "@gleam/core";
import { DEFAULT_AO_PROCESS_ID } from "@gleam/ui/src/tokens/default-tokens.ts";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { ConfirmWallet } from "./ConfirmWallet";
import type { PhraseCandidates } from "./phrase-candidates";
import type { DeriveStandardSeedKey } from "./standard-seed-key";
import { KeyWorkerError } from "./run-key-worker";

afterEach(cleanup);

const CLASSIC = "weY8k2mPq9Lr4TnZx7BvC3Hd5JsA1GfE6uWoRyN0uFk";
const STANDARD = "Qm3xV8cNb2KdLp5TrYh7ZsJ4GwF9AeU1oRnM6iBtR7vP";
const candidates: PhraseCandidates = {
  classic: { scheme: "classic", account: 0, jwk: { n: "c" }, address: CLASSIC },
  standard: { scheme: "standard-seeds", account: 0, jwk: { n: "s" }, address: STANDARD },
  words: ["legal", "winner"],
};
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
const ACCOUNT_JWK = keyfile("z");
const addressOf = async (jwk: { n: string }) => (await import("@gleam/core/src/keys/jwk.ts")).deriveAddress(jwk as never);

const held = (address: string, name: string, source?: WalletSummary["source"]): WalletSummary => ({
  id: name,
  address,
  name,
  method: "jwk",
  publicKey: "",
  createdAt: 0,
  updatedAt: 0,
  backupConfirmedAt: null,
  ...(source ? { source } : {}),
});

interface Holdings {
  ar?: string;
  ao?: string;
  entries?: number;
  fail?: boolean;
}

/** A runtime answering the three reads per address from `holdings`, and the wallet list. */
function runtimeFor(holdings: Record<string, Holdings>, wallets: WalletSummary[] = []): RuntimePort {
  return {
    onMessage: () => () => {},
    send: (async (message: { type: string; payload: { address: string } }) => {
      if (message.type === "getState") return { wallets, activeWalletId: null, session: null };
      const held = holdings[message.payload.address] ?? {};
      if (held.fail) throw new Error("gateway down");
      if (message.type === "getBalance") return held.ar ?? "0";
      if (message.type === "getActivity") return { entries: Array(held.entries ?? 0).fill({}), cursor: null };
      if (message.type === "getTokenBalances") {
        return [
          {
            address: message.payload.address,
            processId: DEFAULT_AO_PROCESS_ID,
            ticker: "AO",
            denomination: 12,
            name: "AO",
            quantity: held.ao ?? "0",
            available: true,
          },
        ];
      }
      throw new Error(`unexpected ${message.type}`);
    }) as RuntimePort["send"],
  };
}

function setup(
  holdings: Record<string, Holdings>,
  value: PhraseCandidates = candidates,
  { wallets = [], derive = vi.fn(async () => ACCOUNT_JWK) }: { wallets?: WalletSummary[]; derive?: DeriveStandardSeedKey } = {},
) {
  const onConfirm = vi.fn();
  const onBack = vi.fn();
  renderWithPlatform(
    <ConfirmWallet
      runtime={runtimeFor(holdings, wallets)}
      candidates={value}
      onBack={onBack}
      onConfirm={onConfirm}
      deriveStandard={derive}
    />,
    fakeAppPlatform(),
  );
  const radio = (name: string) => screen.getByRole("radio", { name: new RegExp(name) }) as HTMLInputElement;
  const continueButton = () => screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement;
  return { onConfirm, onBack, radio, continueButton, derive };
}

const accountField = () => screen.getByLabelText("Account") as HTMLInputElement;
const typeAccount = (value: string) => fireEvent.change(accountField(), { target: { value } });

describe("ConfirmWallet", () => {
  it("shows both addresses by standard with what each holds", async () => {
    setup({ [CLASSIC]: { ar: "12400000000000", ao: "340000000000000", entries: 3 } });
    expect(screen.getByText("Confirm your wallet")).toBeTruthy();
    expect(screen.getByText("Arweave has two wallet standards. You can pick the wallet you want to use below")).toBeTruthy();
    expect(screen.getByText("Arweave classic")).toBeTruthy();
    expect(screen.getByText("Permaweb Standard Seeds v1.0")).toBeTruthy();
    // The whole address shows, in chunks, with no ellipsis.
    const labels = screen.getAllByRole("radio").map((radio) => radio.closest("label")!.textContent!.replace(/\s+/g, ""));
    expect(labels[0]).toContain(CLASSIC);
    expect(labels[1]).toContain(STANDARD);
    await screen.findByText("12.4");
    expect(screen.getByText("340")).toBeTruthy();
    expect(screen.getByText("Yes")).toBeTruthy();
    expect(screen.getByText("None")).toBeTruthy();
  });

  it("recommends Standard Seeds and preselects it when neither address has a balance or activity", async () => {
    const { radio, onConfirm } = setup({});
    await screen.findByText("Recommended");
    expect(radio("Permaweb").checked).toBe(true);
    expect(radio("Arweave classic").checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onConfirm).toHaveBeenCalledWith(candidates.standard);
  });

  it("preselects the funded address and recommends nothing", async () => {
    const { radio } = setup({ [CLASSIC]: { ar: "1" } });
    await waitFor(() => expect(radio("Arweave classic").checked).toBe(true));
    expect(screen.queryByText("Recommended")).toBeNull();
  });

  it("counts activity alone as in use", async () => {
    const { radio } = setup({ [STANDARD]: { entries: 1 } });
    await waitFor(() => expect(radio("Permaweb").checked).toBe(true));
    expect(screen.queryByText("Recommended")).toBeNull();
  });

  it("leaves the choice to the person when both are in use", async () => {
    const { radio } = setup({ [CLASSIC]: { ar: "1" }, [STANDARD]: { entries: 2 } });
    await screen.findAllByText("Yes");
    expect(radio("Arweave classic").checked).toBe(false);
    expect(radio("Permaweb").checked).toBe(false);
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(radio("Arweave classic"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });

  it("recommends nothing and shows a dash when an address couldn't be read", async () => {
    const { radio } = setup({ [STANDARD]: { fail: true } });
    await waitFor(() => expect(screen.getAllByText("—").length).toBe(3));
    expect(screen.queryByText("Recommended")).toBeNull();
    expect(radio("Permaweb").checked).toBe(false);
  });

  it("hands on the classic wallet when picked", async () => {
    const { radio, onConfirm } = setup({});
    await screen.findByText("Recommended");
    fireEvent.click(radio("Arweave classic"));
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onConfirm).toHaveBeenCalledWith(candidates.classic);
  });

  it("offers only the classic wallet when Standard Seeds has no key, and says why", async () => {
    const { radio, onConfirm } = setup({}, { classic: candidates.classic, standard: null, words: candidates.words });
    expect(screen.getByRole("alert").textContent).toBe("This phrase is invalid. Confirm and try again");
    expect(screen.queryByText(/two wallet standards/)).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(radio("Arweave classic").checked).toBe(true);
    await screen.findByText("None");
    expect(screen.queryByText("Recommended")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onConfirm).toHaveBeenCalledWith(candidates.classic);
  });

  describe("account number", () => {
    it("starts on account 1, tucked away, and derives the number typed", async () => {
      const { onConfirm, continueButton, derive } = setup({});
      await screen.findByText("Recommended");
      fireEvent.click(screen.getByRole("button", { name: /Account 1\s*Default/ }));
      // An open number means the person chose Standard Seeds already.
      expect(screen.queryByText("Recommended")).toBeNull();
      typeAccount("3");
      expect(continueButton().disabled).toBe(true);
      const address = await addressOf(ACCOUNT_JWK);
      await waitFor(() => expect(onConfirmReady(continueButton)).toBe(true));
      expect(vi.mocked(derive).mock.calls.at(-1)![0]).toEqual({ words: candidates.words, passphrase: "", walletNumber: 2 });
      fireEvent.click(continueButton());
      expect(onConfirm).toHaveBeenCalledWith({ scheme: "standard-seeds", account: 2, jwk: ACCOUNT_JWK, address });
    });

    it("says a number has no key and never tries a neighbour", async () => {
      const derive = vi.fn<DeriveStandardSeedKey>(async () => {
        throw new KeyWorkerError("Wallet 6 is invalid", true);
      });
      const { continueButton } = setup({}, candidates, { derive });
      fireEvent.click(await screen.findByRole("button", { name: /Account 1\s*Default/ }));
      typeAccount("7");
      expect((await screen.findByRole("alert")).textContent).toBe("Account 7 doesn't have a key. Pick another number.");
      expect(derive).toHaveBeenCalledTimes(1);
      expect(vi.mocked(derive).mock.calls[0]![0].walletNumber).toBe(6);
      expect(continueButton().disabled).toBe(true);
    });

    it("refuses a number outside 1 to 2,147,483,648 without deriving", async () => {
      const { derive, continueButton } = setup({});
      fireEvent.click(await screen.findByRole("button", { name: /Account 1\s*Default/ }));
      for (const value of ["0", "2147483649", "1.5"]) {
        typeAccount(value);
        expect(screen.getByRole("alert").textContent).toBe("Enter a number from 1 to 2,147,483,648.");
      }
      expect(continueButton().disabled).toBe(true);
      expect(derive).not.toHaveBeenCalled();
    });

    it("coming back, marks what Gleam holds and starts on the first account it doesn't", async () => {
      const wallets = [
        held(CLASSIC, "Halo", { scheme: "classic", account: 0 }),
        // Stored before `seed` existed: wallet number 0 is its own phrase's.
        held(STANDARD, "Glint", { scheme: "standard-seeds", account: 0 }),
      ];
      const { radio, derive, continueButton } = setup({}, candidates, { wallets });
      expect(await screen.findByText('This address is already in Gleam as "Halo".')).toBeTruthy();
      expect(radio("Arweave classic").disabled).toBe(true);
      expect(accountField().value).toBe("2");
      await waitFor(() => expect(derive).toHaveBeenCalled());
      expect(vi.mocked(derive).mock.calls[0]![0].walletNumber).toBe(1);
      await waitFor(() => expect(continueButton().disabled).toBe(false));
      expect(radio("Permaweb").checked).toBe(true);

      typeAccount("1");
      expect(await screen.findByText('This address is already in Gleam as "Glint".')).toBeTruthy();
      expect(continueButton().disabled).toBe(true);
    });
  });
});

const onConfirmReady = (continueButton: () => HTMLButtonElement) => !continueButton().disabled;
