import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { RuntimePort } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform as render } from "../../../app-platform/testing";
import type { BiometricUnlockPort } from "../../../app-platform/types";
import { AirgapSection } from "./AirgapSection";

afterEach(() => {
  cleanup();
});

const PASSWORD = "correct horse battery staple 42";

function runtimeWith(enabled: boolean) {
  const send = vi.fn(async ({ type, payload }: { type: string; payload: unknown }) => {
    if (type === "getAirgapMode") return { enabled };
    if (type === "setAirgapMode") {
      const change = payload as { enabled: boolean; password?: string };
      if (!change.enabled && change.password !== PASSWORD) throw new Error("Wrong password. Try again.");
      return undefined;
    }
    return undefined;
  });
  const runtime: RuntimePort = { send: send as unknown as RuntimePort["send"], onMessage: () => () => {} };
  return { runtime, send };
}

function storedPassword(password: string): BiometricUnlockPort {
  return {
    availability: async () => ({ available: true, kind: "fingerprint" }),
    isEnrolled: async () => true,
    enrol: async () => {},
    readPassword: async () => password,
    remove: async () => {},
  };
}

function mount(runtime: RuntimePort, biometrics?: BiometricUnlockPort) {
  render(<AirgapSection runtime={runtime} sheetContainer={document.body} biometrics={biometrics} />, fakeAppPlatform({ runtime }));
}

const toggle = async () => fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: "Airgap mode" }));
const setCalls = (send: ReturnType<typeof vi.fn>) =>
  send.mock.calls.map(([message]) => message as { type: string; payload: unknown }).filter(({ type }) => type === "setAirgapMode");

describe("AirgapSection", () => {
  it("turns the mode on only after the confirmation", async () => {
    const { runtime, send } = runtimeWith(false);
    mount(runtime);
    await toggle();
    expect(await screen.findByText("Keeping the device offline is your responsibility.")).toBeTruthy();
    expect(setCalls(send)).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Turn on Airgap mode" }));
    await waitFor(() => expect(setCalls(send)).toEqual([{ type: "setAirgapMode", payload: { enabled: true } }]));
    await waitFor(() => expect(screen.getByRole("menuitemcheckbox", { name: "Airgap mode" }).getAttribute("aria-checked")).toBe("true"));
  });

  it("asks for the password to turn it off, and keeps it on after a wrong one", async () => {
    const { runtime, send } = runtimeWith(true);
    mount(runtime);
    await toggle();
    fireEvent.click(await screen.findByRole("button", { name: "Turn off Airgap mode" }));
    const field = await screen.findByLabelText("Password");
    expect(setCalls(send)).toEqual([]);

    fireEvent.change(field, { target: { value: "guess" } });
    fireEvent.click(screen.getByRole("button", { name: "Turn off Airgap mode" }));
    expect(await screen.findByText("Wrong password. Try again.")).toBeTruthy();
    // The open sheet hides the screen behind it from the accessibility tree.
    expect(screen.getByRole("menuitemcheckbox", { name: "Airgap mode", hidden: true }).getAttribute("aria-checked")).toBe("true");

    fireEvent.change(field, { target: { value: PASSWORD } });
    fireEvent.click(screen.getByRole("button", { name: "Turn off Airgap mode" }));
    await waitFor(() => expect(screen.getByRole("menuitemcheckbox", { name: "Airgap mode" }).getAttribute("aria-checked")).toBe("false"));
  });

  it("turns it off with the biometric check when one is set up", async () => {
    const { runtime, send } = runtimeWith(true);
    mount(runtime, storedPassword(PASSWORD));
    await toggle();
    fireEvent.click(await screen.findByRole("button", { name: "Turn off Airgap mode" }));
    await waitFor(() =>
      expect(setCalls(send)).toEqual([{ type: "setAirgapMode", payload: { enabled: false, password: PASSWORD } }]),
    );
    expect(screen.queryByLabelText("Password")).toBeNull();
  });

  it("falls back to the password when the stored one no longer opens the vault", async () => {
    const { runtime } = runtimeWith(true);
    mount(runtime, storedPassword("an old password 1"));
    await toggle();
    fireEvent.click(await screen.findByRole("button", { name: "Turn off Airgap mode" }));
    expect(await screen.findByLabelText("Password")).toBeTruthy();
  });
});
