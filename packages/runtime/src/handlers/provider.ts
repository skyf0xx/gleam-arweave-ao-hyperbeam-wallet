import {
  bundlerUrlOf,
  bytesToBase64,
  capabilitiesFor,
  dispatchesViaBundler,
  HARDWARE_MESSAGE_HASH,
  isHardwareWalletMethod,
  isWatchWalletMethod,
  verifyMessage,
  type Grant,
  type ProviderMethod,
  type WalletState,
  type Winston,
  WATCH_ONLY_CONNECT_REFUSAL,
} from "@gleam/core";
import { estimateFee } from "@gleam/core/src/arweave/transfer.ts";
import { readAoTransferMessage } from "@gleam/core/src/ao/transfer-message.ts";
import { readL1TokenTransfer } from "@gleam/core/src/ao/l1-transfer.ts";
import { isUnreadableNameTarget, NAME_TARGET_WINSTON, readNameTarget } from "@gleam/core/src/ao/name-target.ts";
import { COLLECTIBLE_TRANSFER_QUANTITY } from "@gleam/core/src/ao/collectible-transfer.ts";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import {
  PROVIDER_EVENT,
  type ConnectEventPayload,
  type DisconnectEventPayload,
  type ProviderEventName,
  type WalletSwitchEventPayload,
} from "@gleam/messaging/src/page-protocol.ts";
import type { PAGE_METHODS, PageParams } from "../dispatch/methods";
import { dappError } from "../dapp-error";
import type { ApprovalHandler } from "./approval";
import { HARDWARE_FILE_TOO_LARGE } from "./approval-payloads";
import type { ConnectedNotice } from "./connected-notice";
import type { ProviderDataItem, ProviderTransaction } from "./provider-params";
import type { ReadsHandler } from "./reads";
import type { SiteWalletHandler } from "./site-wallet";
import type { WalletLifecycleHandler } from "./wallet-lifecycle";

/** Derived from the wallet's own `gatewayUrl`, never a dApp-supplied hint: a dApp can't redirect a wallet's reads to its own gateway. */
function arweaveConfigFromGatewayUrl(gatewayUrl: string): { protocol: string; host: string; port: number } {
  const url = new URL(gatewayUrl);
  const protocol = url.protocol.replace(":", "");
  const port = url.port ? Number(url.port) : protocol === "https" ? 443 : 80;
  return { protocol, host: url.hostname, port };
}

/** What a provider handler gets once the dispatcher has checked the origin's grant. */
export interface GrantedCall {
  origin: string;
  grant: Grant;
  state: WalletState;
  /** A grant belongs to the origin, not one wallet: every request follows the active wallet, not `grant.walletId`. */
  wallet: WalletState["wallets"][number] | null;
  activeWalletId(): string;
}

/** Only a method whose `PAGE_METHODS` entry says `approval: true` gets this. */
export interface ApprovalCall {
  requestApproval: ApprovalHandler["requestApproval"];
}

export type ProviderHandlers = {
  [M in ProviderMethod]: (
    params: PageParams<M>,
    call: ((typeof PAGE_METHODS)[M]["grant"] extends true ? GrantedCall : { origin: string }) &
      ((typeof PAGE_METHODS)[M]["approval"] extends true ? ApprovalCall : object),
  ) => Promise<unknown>;
};

export type ProviderEventData<TName extends ProviderEventName> = TName extends typeof PROVIDER_EVENT.CONNECT
  ? ConnectEventPayload
  : TName extends typeof PROVIDER_EVENT.DISCONNECT
    ? DisconnectEventPayload
    : WalletSwitchEventPayload;

export interface TokenPreview {
  tokenDenomination: number | null;
  tokenTicker: string | null;
  collectible: boolean;
  /** The ticker or name copies a registered token's, and the process isn't that token. */
  impersonating: boolean;
}

export interface ProviderDeps {
  lifecycle: Pick<WalletLifecycleHandler, "getState">;
  reads: Pick<
    ReadsHandler,
    "getNetworkSettings" | "getBalance" | "tokenBalance" | "userTokens" | "isTokenAdded" | "resolveWatchedToken" | "cachedNameLabel"
  >;
  siteWallet: Pick<SiteWalletHandler, "setUseGleam">;
  grants: {
    findActiveGrant(origin: string): Promise<Grant | null>;
    revokeGrant(req: { origin: string }): Promise<void>;
  };
  favIconFor(origin: string): Promise<string | null>;
  readableActiveAddress(origin: string): Promise<string | null>;
  emitProviderEventToOrigin<TName extends ProviderEventName>(
    origin: string,
    event: TName,
    data: ProviderEventData<TName>,
  ): Promise<void>;
  pushSiteWalletMode(origin: string): Promise<void>;
  connectedNotice: Pick<ConnectedNotice, "connectedSilently" | "disarm">;
  resolveTokenPreview(address: string, processId: string): Promise<TokenPreview>;
  quoteTokenTransferFee(processId: string): Promise<Winston | null>;
}

/** Before the window opens, so the user isn't asked to approve what the device then can't sign. */
function refuseOnHardware(wallet: GrantedCall["wallet"]): void {
  if (wallet && isHardwareWalletMethod(wallet.method)) throw new Error(HARDWARE_FILE_TOO_LARGE);
}

export function createProviderHandlers(deps: ProviderDeps): ProviderHandlers {
  const {
    lifecycle,
    reads,
    siteWallet,
    grants,
    favIconFor,
    readableActiveAddress,
    emitProviderEventToOrigin,
    pushSiteWalletMode,
    connectedNotice,
    resolveTokenPreview,
    quoteTokenTransferFee,
  } = deps;

  /** For every method but `connect`/`disconnect`, the origin's active grant and permissions are already checked. */
  const handlers: ProviderHandlers = {
    async connect({ permissions: wanted, appInfo, userGesture }, { origin, requestApproval }) {
      const state = await lifecycle.getState();
      const active = state.wallets.find((candidate) => candidate.id === state.activeWalletId);
      if (active && isWatchWalletMethod(active.method)) throw new Error(WATCH_ONLY_CONNECT_REFUSAL);

      // An origin whose grant already covers the request resolves without a prompt; only missing permissions are asked for.
      // Without a wallet a leftover grant never short-circuits onboarding.
      const existing = state.activeWalletId ? await grants.findActiveGrant(origin) : null;
      const newPermissions = existing
        ? wanted.filter((permission) => !existing.permissions.includes(permission))
        : wanted;
      if (existing && newPermissions.length === 0) {
        void connectedNotice.connectedSilently(origin, userGesture === true).catch(() => undefined);
        return { granted: existing.permissions };
      }

      // With no wallet yet, the approval window runs onboarding first and the grant goes to the wallet created there.
      const result = await requestApproval({
        kind: "connect",
        origin,
        walletId: state.activeWalletId,
        requestedPermissions: newPermissions,
        appInfo,
        favIconUrl: await favIconFor(origin),
      });

      const activeAddress = await readableActiveAddress(origin);
      if (activeAddress) void emitProviderEventToOrigin(origin, PROVIDER_EVENT.CONNECT, { activeAddress });
      // A site that connected through `window.gleam` chose Gleam, so `window.arweaveWallet` stops forwarding elsewhere.
      await siteWallet.setUseGleam(origin, true);
      await connectedNotice.disarm(origin);
      void pushSiteWalletMode(origin);

      return result;
    },

    async disconnect(_params, { origin }) {
      await grants.revokeGrant({ origin });
      void emitProviderEventToOrigin(origin, PROVIDER_EVENT.DISCONNECT, {});
      return undefined;
    },

    async getPermissions(_params, { grant }) {
      return grant.permissions;
    },
    async getActiveAddress(_params, { wallet }) {
      return wallet?.address ?? null;
    },
    async getAllAddresses(_params, { state }) {
      return state.wallets.map((candidate) => candidate.address);
    },
    async getActivePublicKey(_params, { wallet }) {
      return wallet?.publicKey ?? null;
    },
    async getWalletNames(_params, { state }) {
      return Object.fromEntries(state.wallets.map((candidate) => [candidate.address, candidate.name]));
    },
    async getArweaveConfig() {
      const { gatewayUrl } = await reads.getNetworkSettings();
      return arweaveConfigFromGatewayUrl(gatewayUrl);
    },
    async getBalances(_params, { wallet }) {
      if (!wallet) throw new Error(userErrorMessage("noActiveWalletBalances"));
      return { ar: await reads.getBalance({ address: wallet.address }) };
    },

    sign: ({ transaction }, call) => requestTransactionApproval("sign", transaction, call),
    dispatch: ({ transaction }, call) => requestTransactionApproval("dispatch", transaction, call),

    signDataItem: ({ dataItem }, call) => requestDataItemApproval("signDataItem", [dataItem], call),
    batchSignDataItem: ({ dataItems }, call) => requestDataItemApproval("batchSignDataItem", dataItems, call),

    async encrypt({ data, options }, { origin, activeWalletId, requestApproval }) {
      return requestApproval({ kind: "encrypt", origin, walletId: activeWalletId(), payload: data, encryptAlgorithm: options });
    },
    async decrypt({ data, options }, { origin, activeWalletId, requestApproval }) {
      return requestApproval({ kind: "decrypt", origin, walletId: activeWalletId(), payload: data, encryptAlgorithm: options });
    },

    async transferAoTokens({ token, recipient, amount }, { origin, wallet, activeWalletId, requestApproval }) {
      if (!wallet) throw new Error(userErrorMessage("noActiveWalletSign"));

      // Best-effort: a failed, unresolvable or hanging lookup must never block showing the approval
      // (raced against `TOKEN_METADATA_LOOKUP_TIMEOUT_MS` elsewhere). A `null` falls back to the raw amount.
      const [{ tokenDenomination, tokenTicker, collectible, impersonating }, fee] = await Promise.all([
        resolveTokenPreview(wallet.address, token),
        quoteTokenTransferFee(token),
      ]);
      const collectibleRef =
        collectible && amount === COLLECTIBLE_TRANSFER_QUANTITY ? { id: token } : null;

      return requestApproval({
        kind: "transferAoTokens",
        origin,
        walletId: activeWalletId(),
        recipient,
        amount,
        fee,
        token,
        tokenDenomination,
        tokenTicker,
        ...(collectibleRef ? { collectible: collectibleRef } : {}),
        ...(impersonating ? { tokenImpersonating: true } : {}),
        payload: new Uint8Array(),
        tags: [],
      });
    },

    async signMessage({ data, options: hashAlgorithm }, { origin, wallet, activeWalletId, requestApproval }) {
      if (
        wallet &&
        isHardwareWalletMethod(wallet.method) &&
        (hashAlgorithm ?? HARDWARE_MESSAGE_HASH) !== HARDWARE_MESSAGE_HASH
      ) {
        throw new Error(dappError(`A hardware wallet signs messages with ${HARDWARE_MESSAGE_HASH} only, not ${hashAlgorithm}.`));
      }
      return requestApproval({ kind: "signMessage", origin, walletId: activeWalletId(), payload: data, hashAlgorithm });
    },

    async verifyMessage({ data, signature, publicKey: givenKey, options: hashAlgorithm }, { wallet, grant }) {
      // Checking against the active key tells the site whether a signature is the user's, so it takes ACCESS_PUBLIC_KEY.
      if (givenKey == null && !grant.permissions.includes("ACCESS_PUBLIC_KEY")) {
        throw new Error(dappError(`Missing permission(s) for "verifyMessage" without a publicKey: ACCESS_PUBLIC_KEY`));
      }
      const publicKey = givenKey ?? wallet?.publicKey;
      if (typeof publicKey !== "string" || publicKey.length === 0) {
        throw new Error(dappError("verifyMessage needs a publicKey when no wallet is active."));
      }
      return verifyMessage(publicKey, data.buffer, signature.buffer, hashAlgorithm);
    },

    async tokenBalance({ id }, { wallet }) {
      if (!wallet) throw new Error(userErrorMessage("noActiveWalletTokenBalance"));
      return reads.tokenBalance({ address: wallet.address, id });
    },

    async userTokens({ options }, { wallet, grant }) {
      if (!wallet) throw new Error(userErrorMessage("noActiveWalletTokens"));
      // AO tokens publish their whole balance table, so an exact balance
      // points to one address: balances take the grant that reveals it.
      if (options.fetchBalance && !grant.permissions.includes("ACCESS_ADDRESS")) {
        throw new Error(dappError(`Missing permission(s) for "userTokens" with fetchBalance: ACCESS_ADDRESS`));
      }
      return reads.userTokens({ address: wallet.address, options });
    },

    async isTokenAdded({ id: processId }, { wallet }) {
      if (!wallet) throw new Error(userErrorMessage("noActiveWalletCheckTokens"));
      return reads.isTokenAdded({ address: wallet.address, processId });
    },

    async addToken({ id: processId }, { origin, wallet, requestApproval }) {
      if (!wallet) throw new Error(userErrorMessage("noActiveWalletAddToken"));
      if (await reads.isTokenAdded({ address: wallet.address, processId })) return undefined;
      const token = await reads.resolveWatchedToken({ address: wallet.address, processId });
      return requestApproval({
        kind: "addToken",
        origin,
        walletId: wallet.id,
        address: wallet.address,
        processId,
        // `getTokenBalance` echoes the process id when it finds no ticker.
        ticker: token.ticker === processId ? null : token.ticker,
        name: token.name,
        ...(token.lookalike ? { lookalike: true as const } : {}),
      });
    },
  };

  async function requestTransactionApproval(
    kind: "sign" | "dispatch",
    transaction: ProviderTransaction,
    { origin, wallet, activeWalletId, requestApproval }: GrantedCall & ApprovalCall,
  ): Promise<unknown> {
    if (transaction.digest) refuseOnHardware(wallet);
    const settings = await reads.getNetworkSettings();
    const { gatewayUrl } = settings;
    const dataSize = transaction.digest?.size ?? transaction.data.byteLength;
    // A token transfer moves no AR, so it's read from the transaction's own tags instead; unreadable ones show as plain, warned.
    const l1 = transaction.target
      ? {
          target: transaction.target,
          quantity: transaction.quantity ?? "0",
          data_size: String(dataSize),
          tags: transaction.tags,
        }
      : null;
    const reading = l1 ? readL1TokenTransfer(l1) : null;
    const name = l1 ? readNameTarget(l1) : null;
    const nameLabel = name && wallet ? await reads.cachedNameLabel({ address: wallet.address, id: name.carrier }) : null;
    const tokenTransfer = reading?.kind === "transfer" ? reading : null;
    const tokenMetadata =
      tokenTransfer && wallet ? await resolveTokenPreview(wallet.address, tokenTransfer.processId) : null;
    // A collectible's transfer of 1 shows as that collectible, not as 1 unit of an unknown token.
    const collectible =
      tokenTransfer && tokenMetadata?.collectible && tokenTransfer.quantity === COLLECTIBLE_TRANSFER_QUANTITY
        ? { id: tokenTransfer.processId }
        : null;
    // Without a reward, the previewed quote becomes it, so a gateway can't charge more than approved. A bundled dispatch has no fee.
    const bundled =
      kind === "dispatch" &&
      dispatchesViaBundler(transaction, dataSize, {
        viaBundler: capabilitiesFor(wallet?.method ?? "jwk").dispatchViaBundler,
      });
    const fee = bundled
      ? null
      : (transaction.reward ?? (await estimateFee(gatewayUrl, transaction.target, dataSize)).fee);
    // The displayed fee folds in the winston a token transfer or a name change carries; the signed reward stays `fee`.
    const carried = name ? NAME_TARGET_WINSTON : (tokenTransfer?.value ?? "0");
    const shownFee = fee !== null && carried !== "0" ? (BigInt(fee) + BigInt(carried)).toString() : fee;
    return requestApproval({
      kind,
      origin,
      walletId: activeWalletId(),
      ...(collectible && tokenTransfer
        ? { recipient: tokenTransfer.recipient, amount: tokenTransfer.quantity, token: collectible.id, collectible }
        : tokenTransfer
        ? {
            recipient: tokenTransfer.recipient,
            amount: tokenTransfer.quantity,
            token: tokenTransfer.processId,
            tokenDenomination: tokenMetadata?.tokenDenomination ?? null,
            tokenTicker: tokenMetadata?.tokenTicker ?? null,
            ...(tokenMetadata?.impersonating ? { tokenImpersonating: true } : {}),
          }
        : {
            recipient: transaction.target ?? null,
            amount: transaction.target ? (transaction.quantity ?? "0") : null,
            ...(reading ? { unreadableTokenTransfer: true } : {}),
            ...(l1 && isUnreadableNameTarget(l1) ? { unreadableNameTarget: true } : {}),
          }),
      ...(name ? { nameTarget: { ...name, label: nameLabel } } : {}),
      fee: shownFee,
      payload: transaction.data,
      ...(transaction.digest ? { digest: transaction.digest } : {}),
      tags: transaction.tags,
      gatewayUrl,
      ...(bundled ? { bundlerUrl: bundlerUrlOf(settings) } : {}),
      target: transaction.target,
      quantity: transaction.quantity,
      reward: fee ?? undefined,
      last_tx: transaction.last_tx,
    });
  }

  async function requestDataItemApproval(
    kind: "signDataItem" | "batchSignDataItem",
    items: ProviderDataItem[],
    { origin, wallet, activeWalletId, requestApproval }: GrantedCall & ApprovalCall,
  ): Promise<unknown> {
    if (items.some((item) => item.digest)) refuseOnHardware(wallet);
    const [first] = items;
    const signed = kind === "signDataItem" ? items.slice(0, 1) : items;
    const itemTokenMetadata = await Promise.all(
      signed.map((item) => {
        const transfer = readAoTransferMessage({ target: item.target, tags: item.tags });
        return transfer?.kind === "transfer" && wallet ? resolveTokenPreview(wallet.address, transfer.processId) : null;
      }),
    );
    return requestApproval({
      kind,
      origin,
      walletId: activeWalletId(),
      payload: first!.data,
      tags: first!.tags,
      dataItems: items.map((item) => ({
        data: bytesToBase64(item.data),
        ...(item.digest ? { digest: item.digest } : {}),
        tags: item.tags,
        target: item.target,
        anchor: item.anchor,
      })),
      itemTokenMetadata,
    });
  }

  return handlers;
}
