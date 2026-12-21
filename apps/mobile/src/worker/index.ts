import type { Endpoint } from "comlink";
import { createRuntime } from "@gleam/runtime/src/create-runtime.ts";
import { WorkerTimer } from "../adapters/timer";
import { exposeRuntimeHost } from "./host";
import { LINK_NOTICE } from "./link-notice";
import { createWorkerPlatform, shellFromWorkerName } from "./platform";

// The app compiles against DOM types. Here `self` is the worker's global scope.
const scope = self as unknown as Endpoint;
const timer = new WorkerTimer();
const runtime = createRuntime(createWorkerPlatform(scope, timer, shellFromWorkerName((self as unknown as { name: string }).name)));
exposeRuntimeHost(
  runtime,
  { onResume: () => timer.catchUp(), onLinkNotice: (message) => scope.postMessage({ type: LINK_NOTICE, message }) },
  scope,
);
runtime.start();
runtime.onBrowserStartup();
// There is no install event on mobile. The install work fills in network settings only when none are stored. It is safe to run on every start.
runtime.onInstalled("install");
