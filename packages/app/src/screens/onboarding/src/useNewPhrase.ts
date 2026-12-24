import { useCallback, useEffect, useRef } from "react";
import { createPhrase, type NewPhrase } from "./new-phrase";
import { deriveStandardSeedKey } from "./standard-seed-key";

/**
 * Creates a phrase in the background while the person sets a password.
 * `create` starts one, or returns the one already started, so a refused
 * password doesn't make another. After a failure the next call starts again.
 */
export function useNewPhrase(): { create: () => Promise<NewPhrase>; drop: () => void } {
  const run = useRef<{ controller: AbortController; phrase: Promise<NewPhrase> } | null>(null);

  const create = useCallback(() => {
    if (run.current) return run.current.phrase;
    const controller = new AbortController();
    const started = { controller, phrase: createPhrase(deriveStandardSeedKey, controller.signal) };
    run.current = started;
    started.phrase.catch(() => {
      if (run.current === started) run.current = null;
    });
    return started.phrase;
  }, []);

  const drop = useCallback(() => {
    run.current?.controller.abort();
    run.current = null;
  }, []);

  useEffect(() => drop, [drop]);

  return { create, drop };
}
