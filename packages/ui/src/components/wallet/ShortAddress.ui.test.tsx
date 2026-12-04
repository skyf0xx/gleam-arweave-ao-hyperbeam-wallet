import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ShortAddress } from "./ShortAddress";

afterEach(() => {
  cleanup();
});

const ADDRESS = "weY8dOVhGi9BhGV3B-pkKVWA1ox_n8gzSKOH0J14uFk";

describe("ShortAddress", () => {
  it("keeps whole chunks at each end, on the full address's chunk grid", () => {
    const { container } = render(<ShortAddress address={ADDRESS} />);
    expect(container.textContent).toBe("weY8dOVh···0J14uFk");
  });

  it("keeps one chunk at each end when asked for one", () => {
    const { container } = render(<ShortAddress address={ADDRESS} ends={1} />);
    expect(container.textContent).toBe("weY8···uFk");
  });

  it("keeps the end chunks' emphasis and mutes the rest", () => {
    const { getByText } = render(<ShortAddress address={ADDRESS} />);
    expect(getByText("weY8").className).toContain("text-foreground");
    expect(getByText("dOVh").className).toContain("text-muted");
    expect(getByText("uFk").className).toContain("text-foreground");
  });

  it("sets a quiet address a step dimmer", () => {
    const { getByText } = render(<ShortAddress address={ADDRESS} tone="quiet" />);
    expect(getByText("weY8").className).toContain("text-muted");
    expect(getByText("dOVh").className).toContain("text-faint");
  });

  it("shows an address too short to cut whole", () => {
    const { container } = render(<ShortAddress address="abcdefgh" />);
    expect(container.textContent).toBe("abcdefgh");
  });
});
