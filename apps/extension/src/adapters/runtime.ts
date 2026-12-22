import { defineExtensionMessaging } from "@webext-core/messaging";
import type { RuntimeMessage, RuntimePort } from "@gleam/core";
import type { ProtocolMap } from "@gleam/messaging/src/protocol.ts";

// `target` has no ExtensionMessenger equivalent. Every ProtocolMap call goes from popup to background, so none needs a tabId.
export const messenger = defineExtensionMessaging<ProtocolMap>();

export class WebextCoreRuntimePort implements RuntimePort {
  async send<TPayload, TResponse>(
    message: RuntimeMessage<TPayload>,
    ...target: [string?]
  ): Promise<TResponse> {
    void target;
    const type = message.type as keyof ProtocolMap;
    return messenger.sendMessage(type, message.payload as never) as Promise<TResponse>;
  }

  onMessage<TPayload, TResponse>(
    type: string,
    handler: (payload: TPayload) => TResponse | Promise<TResponse>,
  ): () => void {
    return messenger.onMessage(type as keyof ProtocolMap, (message) =>
      handler(message.data as TPayload) as never,
    );
  }
}

export const runtimePort: RuntimePort = new WebextCoreRuntimePort();
