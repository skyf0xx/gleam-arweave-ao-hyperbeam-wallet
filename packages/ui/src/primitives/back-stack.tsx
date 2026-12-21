import { createContext, useContext, useEffect, useRef } from "react";

/** What a hardware or system back press undoes, newest first. With nothing registered, the shell decides. On Android it minimises. */
export interface BackStack {
  /** `read` returns what to run. It returns `null` while this entry has nothing to undo. */
  register(read: () => (() => void) | null): () => void;
  handle(): boolean;
}

export function createBackStack(): BackStack {
  const entries: Array<() => (() => void) | null> = [];
  return {
    register(read) {
      entries.push(read);
      return () => {
        const index = entries.lastIndexOf(read);
        if (index >= 0) entries.splice(index, 1);
      };
    },
    handle() {
      for (let index = entries.length - 1; index >= 0; index -= 1) {
        const run = entries[index]?.();
        if (run) {
          run();
          return true;
        }
      }
      return false;
    },
  };
}

/** Not set in the popup, side panel or approval window. They have no system back press. */
export const BackStackContext = createContext<BackStack | null>(null);

/** Entries rank by mount order. A later overlay is asked before its screen. */
export function useBackHandler(handler: (() => void) | null | undefined): void {
  const stack = useContext(BackStackContext);
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(() => stack?.register(() => latest.current ?? null), [stack]);
}
