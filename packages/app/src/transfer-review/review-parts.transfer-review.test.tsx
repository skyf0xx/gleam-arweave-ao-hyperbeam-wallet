import { afterEach, describe, expect, it } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderWithPlatform as render } from "../app-platform/testing";
import { TokenValue } from "./review-parts";

const PROCESS = "VvF0Z3xMswxr2CVdLFei2a1NwYffiQ8nIQiPJ1gxJKY";

afterEach(() => {
  cleanup();
});

describe("TokenValue", () => {
  it("truncates a long ticker and keeps the process id chunks in the row", () => {
    const transfer = {
      token: PROCESS,
      ticker: `AO${"x".repeat(60)}`,
      denomination: 12,
      amount: "1000000",
      recipient: "ECvThiUQHWJj-8HsiyF6C8_mgFbr6seluRs2GKyXa7Y",
    };
    const { container } = render(<TokenValue transfer={transfer} />);
    const [ticker, id] = Array.from(container.firstElementChild!.children);
    expect(ticker!.className).toMatch(/\bmin-w-0\b.*\btruncate\b/);
    expect(id!.className).toContain("flex-shrink-0");
  });
});
