import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { type AirgapSignReview, type DeviceSigningSummary, type Tag } from "@gleam/core";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import { AirgapReview } from "./AirgapReview";

afterEach(() => {
  cleanup();
});

const PROCESS = "p8Vt".padEnd(43, "p");

const PLAIN: DeviceSigningSummary = { kind: "transaction", recipient: PROCESS, quantity: "0", fee: "1000", dataSize: "0" };

function show(summary: DeviceSigningSummary, tags: Tag[]) {
  const review: AirgapSignReview = { id: "review-1", summary, tags, dataPreview: " " };
  render(<AirgapReview review={review} walletName="Starlight" />);
}

/** Each place a tag's value appears on screen. */
const shown = (value: string) => screen.queryAllByText(value).length;

describe("AirgapReview: Action tags", () => {
  it("lists every Action of a transaction that carries two", () => {
    show(PLAIN, [
      { name: "Action", value: "Approve" },
      { name: "action", value: "Revoke" },
    ]);

    expect(screen.getByText("Other tags: 2")).toBeTruthy();
    expect(shown("Approve")).toBe(1);
    expect(shown("Revoke")).toBe(1);
  });

  it("shows a single Action once, in its own row", () => {
    show(PLAIN, [
      { name: "Action", value: "Approve" },
      { name: "X-Note", value: "gift" },
    ]);

    expect(screen.getByText("Other tags: 1")).toBeTruthy();
    expect(shown("Approve")).toBe(1);
  });
});
