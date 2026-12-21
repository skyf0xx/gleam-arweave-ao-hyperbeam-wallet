import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { fakeAppPlatform, renderWithPlatform } from "../../../app-platform/testing";
import { Import } from "./Import";

afterEach(cleanup);

describe("Import", () => {
  it("keeps spell check, autocorrect and autofill off the keyfile paste box", () => {
    const { container } = renderWithPlatform(<Import onBack={vi.fn()} onValidJWK={vi.fn()} />, fakeAppPlatform());
    const paste = container.querySelector("textarea")!;
    expect(paste.getAttribute("spellcheck")).toBe("false");
    expect(paste.getAttribute("autocomplete")).toBe("off");
    expect(paste.getAttribute("autocorrect")).toBe("off");
    expect(paste.hasAttribute("data-1p-ignore")).toBe(true);
  });

  it("keeps the screen out of captures while it is open", () => {
    const release = vi.fn();
    const protect = vi.fn(() => release);
    const { unmount } = renderWithPlatform(<Import onBack={vi.fn()} onValidJWK={vi.fn()} />, fakeAppPlatform({ secureScreen: { protect } }));
    expect(protect).toHaveBeenCalledTimes(1);
    unmount();
    expect(release).toHaveBeenCalledTimes(1);
  });
});
