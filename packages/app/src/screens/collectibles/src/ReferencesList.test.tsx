import { afterEach, describe, expect, it } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import type { Reference } from "@gleam/core";
import { renderWithPlatform as render } from "../../../app-platform/testing";
import { ReferencesList } from "./ReferencesList";

afterEach(cleanup);

const REF: Reference = {
  id: "R".repeat(43),
  target: "https://example.com/<b>x</b>",
  offsetName: "392181333m.arweave.net",
  updates: [
    { id: "U".repeat(43), target: "https://newer.example", timestamp: 9 },
    { id: "V".repeat(43), target: "https://older.example", timestamp: 5 },
  ],
};

describe("ReferencesList", () => {
  it("shows the target, the offset name and the updates as plain text", () => {
    render(<ReferencesList references={[REF]} />);
    expect(screen.getByText("https://example.com/<b>x</b>")).toBeTruthy();
    expect(screen.getByText("392181333m.arweave.net")).toBeTruthy();
    const updates = screen.getAllByRole("listitem").map((item) => item.textContent);
    expect(updates).toEqual(["https://newer.example", "https://older.example"]);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("leaves out the fields a reference lacks", () => {
    render(<ReferencesList references={[{ id: "R".repeat(43), target: "https://a.example", updates: [] }]} />);
    expect(screen.queryByText("Offset name")).toBeNull();
    expect(screen.queryByText("Updates")).toBeNull();
  });

  it("renders nothing without references", () => {
    const { container } = render(<ReferencesList references={[]} />);
    expect(container.textContent).toBe("");
  });
});
