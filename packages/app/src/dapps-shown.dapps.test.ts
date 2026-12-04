import { afterEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { setDappsShown, useDappsShown } from "./dapps-shown";

afterEach(() => {
  setDappsShown(true);
});

describe("useDappsShown", () => {
  it("lists dApps until turned off", () => {
    const { result } = renderHook(() => useDappsShown());
    expect(result.current).toBe(true);
    act(() => setDappsShown(false));
    expect(result.current).toBe(false);
    expect(window.localStorage.getItem("gleam:dappsShown")).toBe("false");
  });

  it("follows a change made in another window of the extension", () => {
    const { result } = renderHook(() => useDappsShown());
    act(() => {
      window.localStorage.setItem("gleam:dappsShown", "false");
      window.dispatchEvent(new StorageEvent("storage", { key: "gleam:dappsShown" }));
    });
    expect(result.current).toBe(false);
  });
});
