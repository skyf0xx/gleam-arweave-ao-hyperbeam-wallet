import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, createEvent, fireEvent, screen, waitFor } from "@testing-library/react";
import type { RuntimePort } from "@gleam/core";
import { checkMnemonic } from "@gleam/core/src/keys/mnemonic.ts";
import { deriveAddress } from "@gleam/core/src/keys/jwk.ts";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { OnboardingView } from "./OnboardingView";
import { KeyWorkerError } from "./run-key-worker";
import type { DeriveStandardSeedKey } from "./standard-seed-key";
import { DERIVED_JWK } from "./standard-seed-key.testing";

const derive = vi.fn<DeriveStandardSeedKey>();
vi.mock("./standard-seed-key", () => ({
  deriveStandardSeedKey: (...args: Parameters<DeriveStandardSeedKey>) => derive(...args),
}));

const PASSWORD = "correct horse battery staple";
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const shownWords = () => screen.getAllByRole("listitem").map((item) => item.lastElementChild!.textContent!);
const createdWords = (call = 0) => derive.mock.calls[call]![0].words;

beforeEach(() => {
  derive.mockResolvedValue(DERIVED_JWK);
});
afterEach(() => {
  cleanup();
  derive.mockReset();
  window.getSelection()?.removeAllRanges();
});

function setup({ secureScreen, importWallet }: { secureScreen?: { protect: () => () => void }; importWallet?: () => unknown } = {}) {
  const send = vi.fn(async (message: { type: string }) =>
    message.type === "importWallet" ? (importWallet?.() ?? { id: "w1", name: "Jade", address: "addr" }) : null,
  );
  const onComplete = vi.fn();
  const runtime = { onMessage: vi.fn(() => () => {}), send } as unknown as RuntimePort;
  const view = renderWithPlatform(
    <OnboardingView runtime={runtime} mode="add-wallet" onComplete={onComplete} />,
    fakeAppPlatform(secureScreen ? { secureScreen } : {}),
  );
  fireEvent.click(button("Create a wallet"));
  return { ...view, send, onComplete };
}

function enterPassword() {
  fireEvent.change(screen.getByPlaceholderText("Enter your password"), { target: { value: PASSWORD } });
  fireEvent.click(button("Continue"));
}

async function reachPhrase() {
  enterPassword();
  fireEvent.click(await screen.findByRole("button", { name: "Show recovery phrase" }));
}

function copy(target: Element) {
  const setData = vi.fn();
  const event = createEvent.copy(target, { clipboardData: { setData } });
  fireEvent(target, event);
  return { setData, event };
}

describe("creating a wallet", () => {
  it("saves the wallet of a new 24-word phrase, and never sends the words", async () => {
    const { send } = setup();
    await reachPhrase();
    expect(shownWords()).toEqual(createdWords());
    expect(shownWords()).toHaveLength(24);
    expect(await checkMnemonic(shownWords())).toEqual({ valid: true });
    expect(derive).toHaveBeenCalledTimes(1);
    expect(derive.mock.calls[0]![0]).toEqual({ words: createdWords(), passphrase: "", walletNumber: 0 });

    const seed = await deriveAddress(DERIVED_JWK as never);
    expect(send).toHaveBeenCalledWith({
      type: "importWallet",
      payload: {
        jwk: DERIVED_JWK,
        name: expect.any(String),
        password: PASSWORD,
        source: { scheme: "standard-seeds", account: 0, seed },
      },
    });
    for (const separator of [" ", '","']) {
      expect(JSON.stringify(send.mock.calls)).not.toContain(createdWords().slice(0, 3).join(separator));
    }
  });

  it("keeps the words off the ready screen until asked, and warns about them", async () => {
    const { container } = setup();
    enterPassword();
    await screen.findByText("Your wallet is ready");
    expect(container.textContent).not.toContain(createdWords()[0] + createdWords()[1]!);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText(/DO NOT lose it or reveal it to others/)).toBeTruthy();
  });

  it("shows the words again until the step is left, then continues to the wallet", async () => {
    const { onComplete } = setup();
    await reachPhrase();
    const words = shownWords();
    fireEvent.click(button("Done"));
    fireEvent.click(button("Show recovery phrase"));
    expect(shownWords()).toEqual(words);
    fireEvent.click(button("Back"));
    fireEvent.click(button("Continue to wallet"));
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("creates another phrase when one has no key at the first account", async () => {
    derive.mockRejectedValueOnce(new KeyWorkerError("Wallet 0 is invalid", true));
    setup();
    await reachPhrase();
    expect(derive).toHaveBeenCalledTimes(2);
    expect(shownWords()).toEqual(createdWords(1));
    expect(createdWords(1)).not.toEqual(createdWords(0));
  });

  it("says so when it can't create a phrase, saves nothing, and tries again on Continue", async () => {
    derive.mockRejectedValueOnce(new Error("boom"));
    const { send } = setup();
    enterPassword();
    expect((await screen.findByRole("alert")).textContent).toBe("Gleam couldn't create a phrase. Try again.");
    expect(send).not.toHaveBeenCalledWith(expect.objectContaining({ type: "importWallet" }));
    enterPassword();
    expect(await screen.findByText("Your wallet is ready")).toBeTruthy();
  });

  it("keeps the same phrase when the password is refused", async () => {
    const importWallet = vi.fn().mockImplementationOnce(() => {
      throw new Error("That password didn't work.");
    });
    setup({ importWallet });
    enterPassword();
    await screen.findByRole("alert");
    await reachPhrase();
    expect(derive).toHaveBeenCalledTimes(1);
    expect(shownWords()).toEqual(createdWords());
  });

  it("drops the phrase and stops the work when the person goes back", async () => {
    derive.mockImplementation(() => new Promise(() => {}));
    setup();
    await waitFor(() => expect(derive).toHaveBeenCalledTimes(1));
    fireEvent.click(button("Back"));
    expect(derive.mock.calls[0]![1].aborted).toBe(true);
    fireEvent.click(button("Create a wallet"));
    await waitFor(() => expect(derive).toHaveBeenCalledTimes(2));
    expect(createdWords(1)).not.toEqual(createdWords(0));
  });

  it("keeps the words out of screen captures only while they show", async () => {
    const release = vi.fn();
    const protect = vi.fn(() => release);
    setup({ secureScreen: { protect } });
    enterPassword();
    const show = await screen.findByRole("button", { name: "Show recovery phrase" });
    expect(protect).not.toHaveBeenCalled();
    fireEvent.click(show);
    expect(protect).toHaveBeenCalledTimes(1);
    fireEvent.click(button("Done"));
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe("copying a new phrase", () => {
  it("puts the words on one line without their numbers, and says they're on the clipboard", async () => {
    setup();
    await reachPhrase();
    const list = screen.getByRole("list");
    window.getSelection()!.selectAllChildren(list);
    const { setData, event } = copy(list);
    expect(setData).toHaveBeenCalledWith("text/plain", createdWords().join(" "));
    expect(event.defaultPrevented).toBe(true);
    expect(screen.getByRole("status").textContent).toMatch(/still on your clipboard/);
  });

  it("leaves the clipboard alone when nothing is selected", async () => {
    setup();
    await reachPhrase();
    const { setData } = copy(screen.getByRole("list"));
    expect(setData).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toBe("");
  });
});
