import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { RuntimePort } from "@gleam/core";
import { checkMnemonic } from "@gleam/core/src/keys/mnemonic.ts";
import { deriveAddress } from "@gleam/core/src/keys/jwk.ts";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { CreatePhrase } from "./CreatePhrase";
import { OnboardingView } from "./OnboardingView";
import { KeyWorkerError } from "./run-key-worker";
import type { DeriveStandardSeedKey } from "./standard-seed-key";

// The derivation runs in a Web Worker, which jsdom lacks.
const workerDerive = vi.fn();
vi.mock("./standard-seed-key", () => ({ deriveStandardSeedKey: (...args: unknown[]) => workerDerive(...args) }));

afterEach(() => {
  cleanup();
  workerDerive.mockReset();
});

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
const JWK = keyfile("w");
const PASSWORD = "correct horse battery staple";

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const cell = (n: number) => screen.getByRole("textbox", { name: `Word ${n} of 24` }) as HTMLInputElement;
const paste = (n: number, text: string) => fireEvent.paste(cell(n), { clipboardData: { getData: () => text } });
const shownWords = () => screen.getAllByRole("listitem").map((item) => item.lastElementChild!.textContent!);

function setup(derive: DeriveStandardSeedKey = vi.fn(async () => JWK), secureScreen?: { protect: () => () => void }) {
  const onConfirmed = vi.fn();
  const onBack = vi.fn();
  const view = renderWithPlatform(
    <CreatePhrase onBack={onBack} onConfirmed={onConfirmed} derive={derive} />,
    fakeAppPlatform(secureScreen ? { secureScreen } : {}),
  );
  return { ...view, onConfirmed, onBack, derive };
}

async function reachCheck(): Promise<string[]> {
  fireEvent.click(await screen.findByRole("button", { name: "Show words" }));
  const words = shownWords();
  fireEvent.click(button("I wrote them down"));
  return words;
}

describe("CreatePhrase: write down", () => {
  it("creates a valid 24-word phrase and keeps it hidden until asked", async () => {
    const { derive, container } = setup();
    expect(button("Generating…").disabled).toBe(true);
    expect(screen.getByRole("heading").textContent).toBe("Generating…");
    // Hidden words would look ready to show.
    expect(screen.queryByRole("list")).toBeNull();
    await screen.findByRole("button", { name: "Show words" });
    expect(screen.getByRole("heading").textContent).toBe("Write down your recovery phrase");
    const created = vi.mocked(derive).mock.calls[0]![0].words;
    expect(new Set(shownWords())).toEqual(new Set(["••••••"]));
    expect(container.innerHTML).not.toContain(created[0]);

    fireEvent.click(button("Show words"));
    expect(shownWords()).toEqual(created);
    expect(await checkMnemonic(shownWords())).toEqual({ valid: true });
    expect(shownWords()).toHaveLength(24);
  });

  it("creates another phrase when one has no key at the first account", async () => {
    const derive = vi.fn<DeriveStandardSeedKey>(async () => JWK).mockRejectedValueOnce(new KeyWorkerError("Wallet 0 is invalid", true));
    setup(derive);
    fireEvent.click(await screen.findByRole("button", { name: "Show words" }));
    expect(derive).toHaveBeenCalledTimes(2);
    expect(shownWords()).toEqual(derive.mock.calls[1]![0].words);
    expect(derive.mock.calls[1]![0].words).not.toEqual(derive.mock.calls[0]![0].words);
  });

  it("says so when it can't create one, and tries again", async () => {
    setup(vi.fn<DeriveStandardSeedKey>(async () => JWK).mockRejectedValueOnce(new Error("boom")));
    expect((await screen.findByRole("alert")).textContent).toBe("Gleam couldn't create a phrase. Try again.");
    expect(screen.queryByRole("list")).toBeNull();
    fireEvent.click(button("Try again"));
    expect(await screen.findByRole("button", { name: "Show words" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("stops the work when the person leaves", () => {
    let signal: AbortSignal | undefined;
    const { unmount } = setup((_request, abort) => {
      signal = abort;
      return new Promise(() => {});
    });
    return waitFor(() => expect(signal).toBeDefined()).then(() => {
      unmount();
      expect(signal!.aborted).toBe(true);
    });
  });

  it("keeps both steps out of screen captures", async () => {
    const release = vi.fn();
    const protect = vi.fn(() => release);
    const { unmount } = setup(undefined, { protect });
    await reachCheck();
    expect(protect).toHaveBeenCalledTimes(1);
    expect(release).not.toHaveBeenCalled();
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });
});

describe("CreatePhrase: check", () => {
  it("takes a whole phrase pasted into any box and hands on the wallet derived from it", async () => {
    const { onConfirmed, derive } = setup();
    const words = await reachCheck();
    paste(9, words.map((word, index) => `${index + 1}. ${word}`).join("\n"));
    expect(cell(1).value).toBe(words[0]);
    expect(cell(24).value).toBe(words[23]);
    expect(screen.getByText(/still on your clipboard/)).toBeTruthy();
    fireEvent.click(button("Continue"));
    const address = await deriveAddress(JWK as never);
    await waitFor(() =>
      expect(onConfirmed).toHaveBeenCalledWith(
        { scheme: "standard-seeds", account: 0, jwk: JWK, address },
        { words, address },
      ),
    );
    expect(derive).toHaveBeenCalledTimes(2);
    expect(vi.mocked(derive).mock.calls[1]![0]).toEqual({ words, passphrase: "", walletNumber: 0 });
  });

  it("fills onward from the box a few words are pasted into", async () => {
    setup();
    await reachCheck();
    paste(5, "zoo zebra zone");
    expect([4, 5, 6, 7, 8].map((n) => cell(n).value)).toEqual(["", "zoo", "zebra", "zone", ""]);
    expect(document.activeElement).toBe(cell(8));
  });

  it("refuses more than 24 words, on Enter too", async () => {
    const { onConfirmed } = setup();
    const words = await reachCheck();
    paste(1, `${words.join(" ")} zoo`);
    expect(screen.getByRole("alert").textContent).toMatch(/25 words/);
    expect(button("Continue").disabled).toBe(true);
    fireEvent.submit(document.querySelector("form")!);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("names a word that differs once its box loses focus, and clears it while it is edited", async () => {
    setup();
    const words = await reachCheck();
    const other = words[6] === "zoo" ? "zone" : "zoo";
    fireEvent.focus(cell(7));
    fireEvent.change(cell(7), { target: { value: other } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.blur(cell(7));
    expect(screen.getByRole("alert").textContent).toBe("Word 7 doesn't match your phrase.");
    expect(cell(7).getAttribute("aria-invalid")).toBe("true");
    // Empty boxes aren't mistakes yet.
    expect(cell(8).getAttribute("aria-invalid")).toBe("false");

    fireEvent.focus(cell(7));
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(cell(7), { target: { value: words[6] } });
    fireEvent.blur(cell(7));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("names every word that differs in a paste, and derives nothing on Continue", async () => {
    const { onConfirmed, derive } = setup();
    const words = await reachCheck();
    const other = (index: number) => (words[index] === "zoo" ? "zone" : "zoo");
    paste(1, words.map((word, index) => (index === 6 || index === 8 ? other(index) : word)).join(" "));
    expect(screen.getByRole("alert").textContent).toBe("Words 7, 9 don't match your phrase.");
    fireEvent.click(button("Continue"));
    expect(derive).toHaveBeenCalledTimes(1);
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("names a word that differs when Enter submits from its box", async () => {
    const { onConfirmed } = setup();
    const words = await reachCheck();
    paste(1, words.join(" "));
    fireEvent.focus(cell(7));
    fireEvent.change(cell(7), { target: { value: words[6] === "zoo" ? "zone" : "zoo" } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.submit(document.querySelector("form")!);
    expect(screen.getByRole("alert").textContent).toBe("Word 7 doesn't match your phrase.");
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("refuses the wallet when the entered words derive another address", async () => {
    const { onConfirmed } = setup(vi.fn<DeriveStandardSeedKey>(async () => keyfile("x")).mockResolvedValueOnce(JWK));
    const words = await reachCheck();
    paste(1, words.join(" "));
    fireEvent.click(button("Continue"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/couldn't confirm this phrase/);
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("masks the words and keeps them from password managers, autocorrect and suggestions", async () => {
    setup();
    await reachCheck();
    fireEvent.change(cell(1), { target: { value: "Leg" } });
    expect(cell(1).value).toBe("leg");
    expect(screen.queryByRole("button", { name: "legal" })).toBeNull();
    expect(cell(1).dataset.masked).toBe("true");
    expect(cell(1).getAttribute("autocomplete")).toBe("off");
    expect(cell(1).getAttribute("spellcheck")).toBe("false");
    fireEvent.click(button("Show words"));
    expect(cell(1).dataset.masked).toBe("false");
  });

  it("goes back to the same words, hidden again", async () => {
    setup();
    const words = await reachCheck();
    fireEvent.click(button("Back"));
    expect(new Set(shownWords())).toEqual(new Set(["••••••"]));
    fireEvent.click(button("Show words"));
    expect(shownWords()).toEqual(words);
  });
});

describe("OnboardingView: create from a phrase", () => {
  it("saves only the keyfile and where it came from, never the words", async () => {
    workerDerive.mockResolvedValue(JWK);
    const send = vi.fn(async (message: { type: string }) =>
      message.type === "importWallet" ? { id: "w1", name: "Jade", address: "addr" } : null,
    );
    const runtime = { onMessage: vi.fn(() => () => {}), send } as unknown as RuntimePort;
    const onComplete = vi.fn();
    renderWithPlatform(<OnboardingView runtime={runtime} mode="add-wallet" onComplete={onComplete} />, fakeAppPlatform());

    fireEvent.click(button("Create a wallet"));
    fireEvent.click(button("Recovery phrase"));
    const words = await reachCheck();
    paste(1, words.join(" "));
    fireEvent.click(button("Continue"));
    fireEvent.change(await screen.findByPlaceholderText("Enter your password"), { target: { value: PASSWORD } });
    fireEvent.click(button("Continue"));

    const seed = await deriveAddress(JWK as never);
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        type: "importWallet",
        payload: { jwk: JWK, name: expect.any(String), password: PASSWORD, source: { scheme: "standard-seeds", account: 0, seed } },
      }),
    );
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(JSON.stringify(send.mock.calls)).not.toContain(words.slice(0, 3).join('","'));
    expect(JSON.stringify(send.mock.calls)).not.toContain(words.slice(0, 3).join(" "));
  });
});
