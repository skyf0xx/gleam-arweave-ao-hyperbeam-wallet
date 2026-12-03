import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { ImportChoice } from "./ImportChoice";

afterEach(cleanup);

const rowTexts = () => screen.getAllByRole("button").map((button) => button.textContent ?? "");

describe("ImportChoice", () => {
  it("offers the recovery phrase ahead of the keyfile", () => {
    const onImportPhrase = vi.fn();
    const onImport = vi.fn();
    renderWithPlatform(<ImportChoice onBack={vi.fn()} onImportPhrase={onImportPhrase} onImport={onImport} />, fakeAppPlatform());
    expect(rowTexts().slice(1)).toEqual([expect.stringMatching(/^Recovery phrase/), expect.stringMatching(/^Keyfile/)]);
    screen.getByRole("button", { name: "Recovery phrase" }).click();
    screen.getByRole("button", { name: "Keyfile" }).click();
    expect(onImportPhrase).toHaveBeenCalled();
    expect(onImport).toHaveBeenCalled();
  });
});
