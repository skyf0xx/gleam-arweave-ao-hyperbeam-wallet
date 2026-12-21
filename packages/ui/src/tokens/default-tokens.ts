import { AO_TOKEN } from "@gleam/core";
import { AO_ICON_URL, AR_ICON_URL } from "./default-token-icons";

/** Taken from `DEFAULT_TOKEN_REGISTRY` in `packages/core/src/pricing/token-sources.ts`. That file is the only place this id is defined. */
export const DEFAULT_AO_PROCESS_ID = AO_TOKEN.processId as string;

export type DefaultTokenId = "AR" | "AO";

export interface DefaultTokenIdentity {
  id: DefaultTokenId;
  ticker: string;
  name: string;
  /** `null` for AR, which has no `processId` to match `TokenBalance` entries. */
  processId: string | null;
  defaultDisplayAmount: "0";
  logoUrl: string;
}

export const DEFAULT_AR_TOKEN: DefaultTokenIdentity = {
  id: "AR",
  ticker: "AR",
  name: "Arweave",
  processId: null,
  defaultDisplayAmount: "0",
  logoUrl: AR_ICON_URL,
};

export const DEFAULT_AO_TOKEN: DefaultTokenIdentity = {
  id: "AO",
  ticker: "AO",
  name: "AO",
  processId: DEFAULT_AO_PROCESS_ID,
  defaultDisplayAmount: "0",
  logoUrl: AO_ICON_URL,
};

export const DEFAULT_TOKENS: readonly DefaultTokenIdentity[] = [DEFAULT_AR_TOKEN, DEFAULT_AO_TOKEN];
