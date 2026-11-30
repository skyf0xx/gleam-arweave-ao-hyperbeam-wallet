import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import type { LockSettings, RuntimePort } from "@gleam/core";
import type { BiometricUnlockPort } from "../../../app-platform/types";
import { BiometricError } from "../../../biometrics/biometrics";
import { LockSettingsView } from "./LockSettingsView";

afterEach(() => {
  cleanup();
});

const NEVER: LockSettings = { autoLockTimeout: "never" };

function runtimeWith(checkVaultPassword: (payload: unknown) => unknown = () => undefined) {
  const send = vi.fn(async ({ type, payload }: { type: string; payload: unknown }) => {
    if (type === "getLockSettings") return NEVER;
    if (type === "getSecurityPhrase") return null;
    if (type === "checkVaultPassword") return checkVaultPassword(payload);
    throw new Error(`unexpected ${type}`);
  });
  return { send, onMessage: vi.fn(() => () => {}) } as unknown as RuntimePort & { send: ReturnType<typeof vi.fn> };
}

function biometricPort(overrides: Partial<BiometricUnlockPort> = {}) {
  return {
    availability: vi.fn(async () => ({ available: true, kind: "faceId" }) as const),
    isEnrolled: vi.fn(async () => false),
    enrol: vi.fn(async () => {}),
    readPassword: vi.fn(async () => "unused"),
    remove: vi.fn(async () => {}),
    ...overrides,
  } satisfies BiometricUnlockPort;
}

function renderSettings(runtime: RuntimePort, biometrics?: BiometricUnlockPort) {
  render(<LockSettingsView runtime={runtime} onBack={vi.fn()} onLocked={vi.fn()} biometrics={biometrics} />);
}

function submitPassword(password: string) {
  fireEvent.change(screen.getByPlaceholderText("Enter your Gleam password"), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
}

const bioSwitch = (name = "Unlock with Face ID") => screen.findByRole("menuitemcheckbox", { name });
const isOn = async () => (await bioSwitch()).getAttribute("aria-checked") === "true";

describe("LockSettingsView biometric section", () => {
  it("checks the password, then stores it behind Face ID", async () => {
    const runtime = runtimeWith();
    const biometrics = biometricPort();
    renderSettings(runtime, biometrics);

    fireEvent.click(await bioSwitch());
    submitPassword("correct horse");

    await waitFor(async () => expect(await isOn()).toBe(true));
    expect(runtime.send).toHaveBeenCalledWith({ type: "checkVaultPassword", payload: { password: "correct horse" } });
    expect(biometrics.enrol).toHaveBeenCalledExactlyOnceWith("correct horse");
  });

  it("never stores a password that doesn't open the vault", async () => {
    const biometrics = biometricPort();
    renderSettings(
      runtimeWith(() => {
        throw new Error("That password didn't work. Use the password you unlock Gleam with.");
      }),
      biometrics,
    );

    fireEvent.click(await bioSwitch());
    submitPassword("typo");

    expect(await screen.findByText(/That password didn't work/)).toBeTruthy();
    expect(biometrics.enrol).not.toHaveBeenCalled();
  });

  it("treats a dismissed enrolment prompt as a cancel", async () => {
    const biometrics = biometricPort({
      enrol: vi.fn(async () => {
        throw new BiometricError("cancelled", "User canceled");
      }),
    });
    renderSettings(runtimeWith(), biometrics);

    fireEvent.click(await bioSwitch());
    submitPassword("correct horse");

    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/Face ID cancelled/));
    expect(await isOn()).toBe(false);
  });

  it("turns off a stored password", async () => {
    const biometrics = biometricPort({ isEnrolled: vi.fn(async () => true) });
    renderSettings(runtimeWith(), biometrics);

    await waitFor(async () => expect(await isOn()).toBe(true));
    fireEvent.click(await bioSwitch());

    await waitFor(() => expect(biometrics.remove).toHaveBeenCalledOnce());
    await waitFor(async () => expect(await isOn()).toBe(false));
  });

  it("points to the device settings when no biometrics are enrolled", async () => {
    const biometrics = biometricPort({
      availability: vi.fn(async () => ({ available: false, reason: "not-enrolled" }) as const),
    });
    renderSettings(runtimeWith(), biometrics);

    expect(await screen.findByText(/in your device settings/)).toBeTruthy();
    expect((await bioSwitch("Unlock with biometrics")).hasAttribute("disabled")).toBe(true);
  });

  it("still turns off a stored password when the device can't check biometrics", async () => {
    const biometrics = biometricPort({
      availability: vi.fn(async () => ({ available: false, reason: "not-enrolled" }) as const),
      isEnrolled: vi.fn(async () => true),
    });
    renderSettings(runtimeWith(), biometrics);

    expect(await screen.findByText(/can't check biometrics right now/)).toBeTruthy();
    fireEvent.click(await bioSwitch("Unlock with biometrics"));

    await waitFor(() => expect(biometrics.remove).toHaveBeenCalledOnce());
    expect(await screen.findByText(/in your device settings/)).toBeTruthy();
  });

  it("is hidden without a biometric port", async () => {
    renderSettings(runtimeWith());
    await screen.findByRole("option", { name: "Stay unlocked" });
    expect(screen.queryByText("Biometrics")).toBeNull();
    expect(screen.queryByText(/Face ID/)).toBeNull();
  });
});
