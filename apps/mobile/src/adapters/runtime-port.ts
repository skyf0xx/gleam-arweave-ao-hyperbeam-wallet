import * as Comlink from "comlink";
import type { RuntimeMessage, RuntimePort } from "@gleam/core";
import type { RuntimeHost } from "../worker/host";

/** Errors arrive as `Error`s with the same message. Extension messaging works the same way. */
export function createWorkerRuntimePort(endpoint: Comlink.Endpoint): RuntimePort & Pick<RuntimeHost, "resume" | "pageCall" | "tabClosed" | "openLink"> {
  const host = Comlink.wrap<RuntimeHost>(endpoint);
  // A worker that fails to load never answers. Without this check, every call
  // would wait forever. After the first answer, a later uncaught error is not fatal.
  let answered = false;
  const loadFailure = new Promise<never>((_, reject) => {
    endpoint.addEventListener("error", () => {
      if (!answered) reject(new Error("Gleam couldn't start. Close the app and open it again."));
    });
  });
  loadFailure.catch(() => {});
  const answer = <T>(call: Promise<T>): Promise<T> =>
    Promise.race([
      call.finally(() => {
        answered = true;
      }),
      loadFailure,
    ]);
  return {
    async send<TPayload, TResponse>(message: RuntimeMessage<TPayload>): Promise<TResponse> {
      return (await answer(host.dispatch(message.type, message.payload))) as TResponse;
    },
    resume: () => host.resume(),
    pageCall: (type, data, origin, tabId) => answer(host.pageCall(type, data, origin, tabId)),
    tabClosed: (tabId) => answer(host.tabClosed(tabId)),
    openLink: (url) => answer(host.openLink(url)),
    // The worker sends the UI no runtime messages. No handler would ever be called.
    onMessage: () => () => {},
  };
}
