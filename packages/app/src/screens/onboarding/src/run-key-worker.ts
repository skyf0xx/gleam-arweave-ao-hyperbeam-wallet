type WorkerReply = { ok: true; jwk: unknown } | { ok: false; error: string; invalidWallet?: boolean };

/** A worker's failure. `invalidWallet` is a phrase with no key at the requested wallet number. */
export class KeyWorkerError extends Error {
  constructor(
    message: string,
    readonly invalidWallet = false,
  ) {
    super(message);
    this.name = "KeyWorkerError";
  }
}

/**
 * Sends one message to a fresh key-derivation worker and resolves with
 * the keyfile it replies with. The worker is terminated on reply or abort,
 * so nothing derived outlives the import.
 */
export function runKeyWorker(createWorker: () => Worker, message: unknown, signal: AbortSignal): Promise<unknown> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const worker = createWorker();
    const onAbort = () => {
      worker.terminate();
      reject(signal.reason);
    };
    const settle = () => {
      worker.terminate();
      signal.removeEventListener("abort", onAbort);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    worker.onmessage = (event: MessageEvent<WorkerReply>) => {
      settle();
      if (event.data.ok) resolve(event.data.jwk);
      else reject(new KeyWorkerError(event.data.error, event.data.invalidWallet === true));
    };
    worker.onerror = (event) => {
      settle();
      reject(new Error(event.message || "The recovery phrase couldn't be processed."));
    };
    worker.postMessage(message);
  });
}
