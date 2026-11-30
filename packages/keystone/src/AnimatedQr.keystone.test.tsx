import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { UR, UREncoder } from "@ngraveio/bc-ur";
import { AnimatedQr } from "./AnimatedQr";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("AnimatedQr", () => {
  it("numbers each frame within its cycle", () => {
    vi.useFakeTimers();
    const encoder = new UREncoder(new UR(Buffer.alloc(250, 1), "bytes"), 100);
    expect(encoder.fragmentsLength).toBe(3);
    const onFrame = vi.fn();
    render(<AnimatedQr encoder={encoder} label="Signature" onFrame={onFrame} intervalMs={100} />);
    act(() => vi.advanceTimersByTime(400));
    expect(onFrame.mock.calls.map(([frame]) => frame)).toEqual([
      { index: 2, total: 3 },
      { index: 3, total: 3 },
      { index: 1, total: 3 },
      { index: 2, total: 3 },
    ]);
  });
});
