import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import type { BackupStatus, RuntimePort } from "@gleam/core";
import { BackupSection } from "./BackupSection";

afterEach(cleanup);

function runtimeWith(status: BackupStatus): RuntimePort {
  return { send: vi.fn(async () => status), onMessage: () => () => {} } as unknown as RuntimePort;
}

const OFF: BackupStatus = { provider: "google", enabled: false, lastBackupAt: null, problem: null };

describe("BackupSection", () => {
  it("names the drive and says when backup is off", async () => {
    render(<BackupSection runtime={runtimeWith(OFF)} provider="google" onOpen={vi.fn()} />);
    expect(await screen.findByText("Google Drive")).toBeTruthy();
    expect(screen.getByText("Backup & sync")).toBeTruthy();
    expect(screen.getByText("Off")).toBeTruthy();
  });

  it("shows the last backup when it is current", async () => {
    render(<BackupSection runtime={runtimeWith({ ...OFF, enabled: true, lastBackupAt: Date.now() })} provider="google" onOpen={vi.fn()} />);
    expect(await screen.findByText("Last synced · just now")).toBeTruthy();
  });

  it("shows what needs the user", async () => {
    render(<BackupSection runtime={runtimeWith({ ...OFF, enabled: true, problem: "signIn" })} provider="google" onOpen={vi.fn()} />);
    expect(await screen.findByText("Needs sign-in")).toBeTruthy();
  });

  it("opens the Backup screen", async () => {
    const onOpen = vi.fn();
    render(<BackupSection runtime={runtimeWith(OFF)} provider="google" onOpen={onOpen} />);
    fireEvent.click(await screen.findByText("Google Drive"));
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("holds the row while Airgap mode is on", async () => {
    const onOpen = vi.fn();
    render(<BackupSection runtime={runtimeWith({ ...OFF, enabled: true, problem: "signIn" })} provider="google" onOpen={onOpen} disabled />);
    expect(await screen.findByText("Disabled in Airgap mode")).toBeTruthy();
    fireEvent.click(screen.getByText("Google Drive"));
    expect(onOpen).not.toHaveBeenCalled();
  });
});
