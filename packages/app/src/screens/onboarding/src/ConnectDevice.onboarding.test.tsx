import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import type { RuntimePort } from "@gleam/core";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { ConnectDevice } from "./ConnectDevice";

afterEach(cleanup);

const runtime = {} as RuntimePort;

describe("ConnectDevice guide link", () => {
  it("links to the airgap guide while pairing an air-gapped wallet", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    renderWithPlatform(<ConnectDevice device="airgap" runtime={runtime} onBack={vi.fn()} onConnected={vi.fn()} />, fakeAppPlatform());
    screen.getByRole("button", { name: "Learn more" }).click();
    expect(open.mock.calls[0]?.[0]).toMatch(/\/airgap/);
    open.mockRestore();
  });

  it("shows no guide link for a hardware wallet", () => {
    renderWithPlatform(<ConnectDevice device="keystone" runtime={runtime} onBack={vi.fn()} onConnected={vi.fn()} />, fakeAppPlatform());
    expect(screen.queryByRole("button", { name: "Learn more" })).toBeNull();
  });
});
