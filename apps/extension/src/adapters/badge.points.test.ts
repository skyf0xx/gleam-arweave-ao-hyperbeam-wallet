import { beforeEach, describe, expect, it, vi } from "vitest";

const setBadgeText = vi.fn(async () => {});
const setBadgeBackgroundColor = vi.fn(async () => {});
const setBadgeTextColor = vi.fn(async () => {});
vi.mock("wxt/browser", () => ({ browser: { action: { setBadgeText, setBadgeBackgroundColor, setBadgeTextColor } } }));

const { actionBadge, actionPriceTicker } = await import("./badge");

beforeEach(() => vi.clearAllMocks());

describe("actionBadge", () => {
  it("shows a dot on the toolbar icon", async () => {
    await actionBadge.setDot(true);

    expect(setBadgeText).toHaveBeenCalledWith({ text: "•" });
    expect(setBadgeBackgroundColor).toHaveBeenCalledWith({ color: "#4a0d9a" });
    expect(setBadgeTextColor).toHaveBeenCalledWith({ color: "#ffffff" });
  });

  it("clears it", async () => {
    await actionBadge.setDot(false);

    expect(setBadgeText).toHaveBeenCalledWith({ text: "" });
  });

  it("shows the price ticker, and the dot over it until the dot clears", async () => {
    await actionPriceTicker.setText("$4.2");
    expect(setBadgeText).toHaveBeenLastCalledWith({ text: "$4.2" });

    await actionBadge.setDot(true);
    expect(setBadgeText).toHaveBeenLastCalledWith({ text: "•" });

    await actionPriceTicker.setText("$4.3");
    expect(setBadgeText).toHaveBeenLastCalledWith({ text: "•" });

    await actionBadge.setDot(false);
    expect(setBadgeText).toHaveBeenLastCalledWith({ text: "$4.3" });
  });

  it("takes the ticker off when it is cleared", async () => {
    await actionPriceTicker.setText("");

    expect(setBadgeText).toHaveBeenLastCalledWith({ text: "" });
  });
});
