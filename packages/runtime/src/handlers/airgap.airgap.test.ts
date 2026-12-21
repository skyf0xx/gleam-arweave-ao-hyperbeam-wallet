import { describe, expect, it } from "vitest";
import { InMemoryStorage } from "../../testing";
import { AIRGAP_MODE_KEY } from "../storage-keys";
import { loadAirgapMode, saveAirgapMode } from "./airgap";

const PASSWORD = "correct horse battery staple 42";

const vault = {
  async checkVaultPassword({ password }: { password: string }) {
    if (password !== PASSWORD) throw new Error("Wrong password.");
  },
};

describe("airgap mode", () => {
  it("is off until turned on", async () => {
    const storage = new InMemoryStorage();
    expect(await loadAirgapMode(storage)).toEqual({ enabled: false });
    await storage.set(AIRGAP_MODE_KEY, { enabled: "yes" });
    expect(await loadAirgapMode(storage)).toEqual({ enabled: false });
  });

  it("turns on without a password", async () => {
    const storage = new InMemoryStorage();
    await saveAirgapMode(storage, vault, { enabled: true });
    expect(await loadAirgapMode(storage)).toEqual({ enabled: true });
  });

  it("stays on when turning it off with the wrong password", async () => {
    const storage = new InMemoryStorage();
    await saveAirgapMode(storage, vault, { enabled: true });
    await expect(saveAirgapMode(storage, vault, { enabled: false, password: "guess" })).rejects.toThrow("Wrong password.");
    expect(await loadAirgapMode(storage)).toEqual({ enabled: true });

    await saveAirgapMode(storage, vault, { enabled: false, password: PASSWORD });
    expect(await loadAirgapMode(storage)).toEqual({ enabled: false });
  });

  it("asks for the password when the request's value isn't true", async () => {
    const storage = new InMemoryStorage();
    await saveAirgapMode(storage, vault, { enabled: true });
    const sloppy = { enabled: 1 } as unknown as Parameters<typeof saveAirgapMode>[2];
    await expect(saveAirgapMode(storage, vault, sloppy)).rejects.toThrow("Wrong password.");
    expect(await loadAirgapMode(storage)).toEqual({ enabled: true });
  });
});
