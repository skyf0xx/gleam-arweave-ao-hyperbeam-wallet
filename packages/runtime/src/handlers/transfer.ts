import {
  estimateFee,
  finishTransfer as finishArweaveTransfer,
  prepareTransfer as prepareArweaveTransfer,
} from "@gleam/core/src/arweave/transfer.ts";
import { signDataItemWithSigner } from "@gleam/core/src/arweave/data-item.ts";
import { queryActivityTransactions } from "@gleam/core/src/arweave/graphql.ts";
import { getBalance as getArBalance } from "@gleam/core/src/arweave/balance.ts";
import { signTransactionWithSigner, type ArweaveTransactionJson } from "@gleam/core/src/arweave/transaction.ts";
import { assertCoversNetworkFee, prepareCollectibleTransfer } from "@gleam/core/src/ao/collectible-transfer.ts";
import { estimateL1TransferFee, prepareL1TokenTransfer } from "@gleam/core/src/ao/l1-transfer.ts";
import { assertHoldsName, estimateNameTargetFee, prepareNameTarget } from "@gleam/core/src/ao/name-target.ts";
import {
  finishTransfer as finishAoTransfer,
  prepareTransfer as prepareAoTransfer,
} from "@gleam/core/src/ao/transfer.ts";
import { assessRecipient } from "@gleam/core/src/recipients/index.ts";
import {
  capabilityRefusal,
  collectibleSendRefusal,
  isHardwareWalletMethod,
  type ActivityEntry,
  type CollectibleSendDraft,
  type CollectibleSendRequest,
  type NameTargetDraft,
  type NameTargetRequest,
  type RecipientAssessment,
  type NetworkSettings,
  type Signer,
  type StoragePort,
  type TokenTransport,
  type TransferDraft,
  type UnsignedPayload,
  type TransferFeeQuote,
  type Wallet,
  type Winston,
  isValidContact,
} from "@gleam/core";
import { updateStored } from "../storage-update";
import type { KeySession } from "./key-session";
import { userErrorMessage } from "@gleam/core/src/models/user-errors.ts";
import { activityLogKey, loadActivityLog, loadNetworkSettings, loadWallets, parseActivityLog, requireWallet } from "../stored-data";
import { CONTACTS_KEY } from "../storage-keys";
import { dappError } from "../dapp-error";
import { assertNameTargetMatches, assertTransferMatches } from "./prepared-check";
import { readL1NodeUrls } from "../peers";

/**
 * `submitTransfer` throws a "wallet is locked" error if no key is cached
 * for `req.walletId`: the caller (`SendView`) has no password field to
 * fall back to, so the UI routes the user to the unlock screen instead.
 *
 * A hardware wallet signs in the approval window, never here:
 * `submitTransfer` opens it through `DeviceTransferApprovals` and
 * resolves once the device-signed transfer is posted.
 */
export interface SubmitTransferRequest extends TransferDraft {
  walletId: string;
}

export type EstimateTransferRequest = SubmitTransferRequest;

export interface DeviceTransferApprovals {
  requestTransfer(req: SubmitTransferRequest): Promise<{ txId: string }>;
  requestNameTarget?(req: NameTargetRequest): Promise<{ txId: string }>;
}

/**
 * The fee the user saw, which an L1 send pays exactly. There is no fallback
 * to a fresh quote: that would let the gateway set the fee after the review.
 */
function approvedFee(req: { fee?: Winston | null }): Winston {
  // arweave-js fetches its own price for an undefined reward, so this must reject on shape, not just presence.
  if (typeof req.fee !== "string" || !/^\d+$/.test(req.fee)) throw new Error(userErrorMessage("noApprovedFee"));
  return req.fee;
}

const FIRST_SEEN_LOOKUP_LIMIT = 100;

export interface CollectibleCache {
  forgetCollectible(req: { address: string; id: string }): Promise<void>;
  setCachedNameTarget?(req: { address: string; id: string; target: string }): Promise<void>;
}

export interface TokenRoutes {
  tokenTransport(req: { processId: string }): Promise<TokenTransport>;
}

export class TransferHandler {
  constructor(
    private readonly storage: StoragePort,
    private readonly keySession: Pick<KeySession, "getSigner" | "getWalletMethod">,
    private readonly approvals?: DeviceTransferApprovals,
    private readonly collectibles?: CollectibleCache,
    private readonly tokens?: TokenRoutes,
  ) {}

  /** `"l1"` takes a transfer as an L1 transaction; `"mu"` is a legacy token, or AR. */
  private async transportOf(req: TransferDraft): Promise<TokenTransport> {
    if (req.collectible || req.token === null || !this.tokens) return "mu";
    return this.tokens.tokenTransport({ processId: req.token });
  }

  private loadNetworkSettings(): Promise<NetworkSettings> {
    return loadNetworkSettings(this.storage);
  }

  private async loadWallet(walletId: string): Promise<Wallet> {
    return requireWallet(await loadWallets(this.storage), walletId);
  }

  private async appendActivityLog(address: string, entry: ActivityEntry): Promise<void> {
    await updateStored(this.storage, activityLogKey(address), (raw) => [entry, ...parseActivityLog(raw)]);
  }

  private async signerFor(walletId: string): Promise<Signer> {
    const signer = await this.keySession.getSigner(walletId);
    if (!signer) {
      throw new Error(userErrorMessage("walletLocked", { wallet: walletId }));
    }
    return signer;
  }

  /** Underestimates for a first-seen recipient, since the gateway's new-wallet fee needs a known target; `estimateTransfer`'s quote is what's enforced. */
  async getArFee(): Promise<Winston> {
    const settings = await this.loadNetworkSettings();
    const { fee } = await estimateFee(settings.gatewayUrl);
    return fee;
  }

  /**
   * An AO token transfer has no sender-side fee, returning `fee: null`
   * rather than a fabricated `0`, unless the token moves on L1.
   * Recipient checks take many seconds (gateway GraphQL), so the send
   * screen asks `assessRecipient` for them separately.
   */
  async estimateTransfer(req: EstimateTransferRequest): Promise<TransferFeeQuote> {
    const settings = await this.loadNetworkSettings();
    const wallet = await this.loadWallet(req.walletId);

    if (req.token !== null) {
      if ((await this.transportOf(req)) === "mu") return { fee: null };
      const [fee, balance] = await Promise.all([
        estimateL1TransferFee(settings.gatewayUrl, req.token),
        getArBalance(wallet.address, settings.gatewayUrl),
      ]);
      assertCoversNetworkFee(balance, fee);
      return { fee };
    }

    const { fee } = await estimateFee(settings.gatewayUrl, req.recipient);
    return { fee };
  }

  private async loadRecipientHistory(settings: NetworkSettings, address: string): Promise<[ActivityEntry[], ActivityEntry[]]> {
    return Promise.all([
      loadActivityLog(this.storage, address),
      queryActivityTransactions(address, settings.gatewayUrl, FIRST_SEEN_LOOKUP_LIMIT).catch(() => []),
    ]);
  }

  private async loadKnownAddresses(): Promise<string[]> {
    const [contacts, wallets] = await Promise.all([
      this.storage.get<unknown>(CONTACTS_KEY),
      loadWallets(this.storage),
    ]);
    const addresses: string[] = Array.isArray(contacts) ? contacts.filter(isValidContact).map((contact) => contact.address) : [];
    addresses.push(...wallets.map((wallet) => wallet.address));
    return addresses;
  }

  async assessRecipient(req: { walletId: string; recipient: string }): Promise<RecipientAssessment> {
    const settings = await this.loadNetworkSettings();
    const wallet = await this.loadWallet(req.walletId);
    const [[localLog, gatewayEntries], known] = await Promise.all([
      this.loadRecipientHistory(settings, wallet.address),
      this.loadKnownAddresses(),
    ]);
    return assessRecipient(req.recipient, [...localLog, ...gatewayEntries], known);
  }

  async estimateCollectibleSend(req: CollectibleSendDraft): Promise<TransferFeeQuote> {
    const settings = await this.loadNetworkSettings();
    const wallet = await this.loadWallet(req.walletId);
    refuseCollectibleSend(wallet.address, req.recipient, req.collectible.id);
    const [fee, balance] = await Promise.all([
      estimateL1TransferFee(settings.gatewayUrl, req.collectible.id),
      getArBalance(wallet.address, settings.gatewayUrl),
    ]);
    assertCoversNetworkFee(balance, fee);
    return { fee };
  }

  async sendCollectible(req: CollectibleSendRequest): Promise<{ txId: string }> {
    return this.submitTransfer({
      walletId: req.walletId,
      recipient: req.recipient,
      token: null,
      amount: "0",
      fee: req.fee,
      collectible: {
        id: req.collectible.id,
        ...(req.collectible.name !== undefined ? { name: req.collectible.name } : {}),
        ...(req.collectible.imageUrl !== undefined ? { imageUrl: req.collectible.imageUrl } : {}),
      },
    });
  }

  private async carrierHosts(settings: NetworkSettings): Promise<string[]> {
    const nodes = await readL1NodeUrls(this.storage);
    return [...new Set([settings.gatewayUrl, ...nodes, ...(settings.activePeerUrl ? [settings.activePeerUrl] : [])])];
  }

  async estimateNameTarget(req: NameTargetDraft): Promise<TransferFeeQuote> {
    const settings = await this.loadNetworkSettings();
    const wallet = await this.loadWallet(req.walletId);
    const [fee, balance] = await Promise.all([
      estimateNameTargetFee(settings.gatewayUrl, req.carrier),
      getArBalance(wallet.address, settings.gatewayUrl),
    ]);
    assertCoversNetworkFee(balance, fee);
    return { fee };
  }

  async setNameTarget(req: NameTargetRequest): Promise<{ txId: string }> {
    const method = await this.keySession.getWalletMethod(req.walletId);
    const refusal = method === null ? null : capabilityRefusal(method, "signTransaction", "change a name's target");
    if (refusal) throw new Error(refusal);
    if (method !== null && isHardwareWalletMethod(method)) {
      if (!this.approvals?.requestNameTarget) throw new Error(dappError("Hardware wallet name changes aren't wired to the approval window."));
      return this.approvals.requestNameTarget(req);
    }
    const settings = await this.loadNetworkSettings();
    const signer = await this.signerFor(req.walletId);
    let txId: string;
    try {
      const unsigned = await this.prepareDeviceNameTarget(req, signer.owner);
      assertNameTargetMatches({ carrier: req.carrier, target: req.target, fee: approvedFee(req) }, unsigned);
      ({ txId } = await finishArweaveTransfer(
        settings.gatewayUrl,
        unsigned.transaction,
        await signTransactionWithSigner(unsigned.transaction, signer),
        signer.owner,
      ));
    } catch (error) {
      console.error(`setNameTarget failed (carrier=${req.carrier}):`, error);
      throw error;
    }
    await this.recordNameTarget(signer.address, req);
    return { txId };
  }

  /** Reads the carrier's state live first, so a name sold or listed since the gallery loaded is refused before signing. */
  async prepareDeviceNameTarget(req: NameTargetRequest, ownerB64Url: string): Promise<UnsignedPayload & { kind: "transaction" }> {
    const settings = await this.loadNetworkSettings();
    const wallet = await this.loadWallet(req.walletId);
    const fee = approvedFee(req);
    const [, balance] = await Promise.all([
      assertHoldsName(req.carrier, wallet.address, await this.carrierHosts(settings)),
      getArBalance(wallet.address, settings.gatewayUrl),
    ]);
    assertCoversNetworkFee(balance, fee);
    const transaction = await prepareNameTarget(settings.gatewayUrl, ownerB64Url, req.carrier, req.target, fee);
    return { kind: "transaction", transaction };
  }

  async finishDeviceNameTarget(
    req: NameTargetRequest,
    unsigned: UnsignedPayload,
    signature: Uint8Array,
    expectedOwner: string,
  ): Promise<{ txId: string }> {
    if (unsigned.kind !== "transaction") throw new Error(dappError("A name change is an L1 transaction."));
    const wallet = await this.loadWallet(req.walletId);
    const settings = await this.loadNetworkSettings();
    let txId: string;
    try {
      ({ txId } = await finishArweaveTransfer(settings.gatewayUrl, unsigned.transaction, signature, expectedOwner));
    } catch (error) {
      console.error(`Device name change failed (carrier=${req.carrier}):`, error);
      throw error;
    }
    await this.recordNameTarget(wallet.address, req);
    return { txId };
  }

  /** Never throws: the network has already accepted the change. */
  private async recordNameTarget(address: string, req: NameTargetRequest): Promise<void> {
    try {
      await this.collectibles?.setCachedNameTarget?.({ address, id: req.carrier, target: req.target });
    } catch (error) {
      console.error(`Couldn't update the cached name ${req.carrier}:`, error);
    }
  }

  private async prepareCollectibleSend(req: SubmitTransferRequest, ownerB64Url: string): Promise<ArweaveTransactionJson> {
    const collectible = req.collectible;
    if (!collectible) throw new Error(userErrorMessage("notCollectibleSend"));
    const settings = await this.loadNetworkSettings();
    const wallet = await this.loadWallet(req.walletId);
    refuseCollectibleSend(wallet.address, req.recipient, collectible.id);
    const [transaction, balance] = await Promise.all([
      prepareCollectibleTransfer(settings.gatewayUrl, ownerB64Url, collectible.id, req.recipient, approvedFee(req)),
      getArBalance(wallet.address, settings.gatewayUrl),
    ]);
    assertCoversNetworkFee(balance, approvedFee(req));
    return transaction;
  }

  private async prepareL1TokenSend(req: SubmitTransferRequest, ownerB64Url: string): Promise<ArweaveTransactionJson> {
    if (req.token === null) throw new Error(userErrorMessage("notTokenSend"));
    const settings = await this.loadNetworkSettings();
    const wallet = await this.loadWallet(req.walletId);
    const [transaction, balance] = await Promise.all([
      prepareL1TokenTransfer(settings.gatewayUrl, ownerB64Url, req.token, req.recipient, req.amount, approvedFee(req)),
      getArBalance(wallet.address, settings.gatewayUrl),
    ]);
    assertCoversNetworkFee(balance, approvedFee(req));
    return transaction;
  }

  /**
   * For an AO send, "submitted" means the Messenger Unit accepted and
   * scheduled the signed data item, not that the process executed the
   * `Transfer` handler or the recipient's balance updated — the entry is
   * written `status: "pending"` on that acceptance, the same tier of
   * certainty the AR path commits to for gateway-accepted-but-unmined.
   */
  async submitTransfer(req: SubmitTransferRequest): Promise<{ txId: string }> {
    const method = await this.keySession.getWalletMethod(req.walletId);
    const transport = await this.transportOf(req);
    // Not every hardware wallet can sign a legacy AO send's data item.
    const refusal =
      method === null
        ? null
        : req.collectible
          ? capabilityRefusal(method, "signTransaction", "send collectibles")
          : req.token !== null
            ? transport === "l1"
              ? capabilityRefusal(method, "signTransaction", "send this token")
              : capabilityRefusal(method, "signDataItem", "send AO tokens")
            : null;
    if (refusal) throw new Error(refusal);
    if (method !== null && isHardwareWalletMethod(method)) {
      if (!this.approvals) throw new Error(dappError("Hardware wallet sends aren't wired to the approval window."));
      return this.approvals.requestTransfer(req);
    }

    const settings = await this.loadNetworkSettings();
    const signer = await this.signerFor(req.walletId);
    const { address } = signer;

    let txId: string;
    try {
      const unsigned = await this.prepareDeviceTransfer(req, signer.owner);
      assertTransferMatches(
        {
          recipient: req.recipient,
          amount: req.amount,
          token: req.token,
          // An AO data item carries no fee.
          fee: unsigned.kind === "transaction" ? approvedFee(req) : "",
          collectible: req.collectible,
        },
        unsigned,
      );
      if (unsigned.kind === "transaction") {
        ({ txId } = await finishArweaveTransfer(
          settings.gatewayUrl,
          unsigned.transaction,
          await signTransactionWithSigner(unsigned.transaction, signer),
          signer.owner,
        ));
      } else if (unsigned.kind === "dataItem") {
        ({ messageId: txId } = await finishAoTransfer(unsigned.raw, await signDataItemWithSigner(unsigned.raw, signer), signer.owner));
      } else {
        throw new Error(dappError("A transfer can't be signed as a message."));
      }
    } catch (error) {
      // Logged here: the service worker's console is separate from the caller's, so a re-throw alone loses the stack.
      console.error(`submitTransfer failed (${describeSend(req)}):`, error);
      throw error;
    }

    await this.recordSend(address, req, txId);
    return { txId };
  }

  /** Never throws: the network already accepted the send, so an error here must not show it as failed. */
  private async recordSend(address: string, req: SubmitTransferRequest, txId: string): Promise<void> {
    try {
      await this.writeSendRecord(address, req, txId);
    } catch (error) {
      console.error(`Couldn't record the accepted send ${txId}:`, error);
    }
  }

  private async writeSendRecord(address: string, req: SubmitTransferRequest, txId: string): Promise<void> {
    // A collectible send settles through the gateway index like an AR send, so it carries no `token`.
    await this.appendActivityLog(address, {
      txId,
      type: "send",
      status: "pending",
      address: req.recipient,
      amount: req.collectible ? null : req.amount,
      tags: [],
      timestamp: Date.now(),
      token: req.collectible ? null : req.token,
      ...(req.collectible ? { collectible: req.collectible } : {}),
    });
    if (req.collectible) await this.collectibles?.forgetCollectible({ address, id: req.collectible.id });
  }

  async prepareDeviceTransfer(req: SubmitTransferRequest, ownerB64Url: string): Promise<UnsignedPayload> {
    if (req.collectible) {
      return { kind: "transaction", transaction: await this.prepareCollectibleSend(req, ownerB64Url) };
    }
    if (req.token === null) {
      const settings = await this.loadNetworkSettings();
      const transaction = await prepareArweaveTransfer(settings.gatewayUrl, ownerB64Url, req.recipient, req.amount, approvedFee(req));
      return { kind: "transaction", transaction };
    }
    if ((await this.transportOf(req)) === "l1") {
      return { kind: "transaction", transaction: await this.prepareL1TokenSend(req, ownerB64Url) };
    }
    return { kind: "dataItem", raw: prepareAoTransfer(ownerB64Url, req.token, req.recipient, req.amount) };
  }

  async finishDeviceTransfer(
    req: SubmitTransferRequest,
    unsigned: UnsignedPayload,
    signature: Uint8Array,
    expectedOwner: string,
  ): Promise<{ txId: string }> {
    const wallet = await this.loadWallet(req.walletId);
    let txId: string;
    try {
      if (unsigned.kind === "transaction") {
        const settings = await this.loadNetworkSettings();
        ({ txId } = await finishArweaveTransfer(settings.gatewayUrl, unsigned.transaction, signature, expectedOwner));
      } else if (unsigned.kind === "dataItem") {
        ({ messageId: txId } = await finishAoTransfer(unsigned.raw, signature, expectedOwner));
      } else {
        throw new Error(dappError("A transfer can't finish with a message signature."));
      }
    } catch (error) {
      console.error(`Device transfer failed (${describeSend(req)}):`, error);
      throw error;
    }
    await this.recordSend(wallet.address, req, txId);
    return { txId };
  }
}

function refuseCollectibleSend(sender: string, recipient: string, assetId: string): void {
  const refusal = collectibleSendRefusal({ sender, recipient, assetId });
  if (refusal) throw new Error(refusal);
}

function describeSend(req: SubmitTransferRequest): string {
  return req.collectible ? `collectible=${req.collectible.id}` : `token=${req.token ?? "AR"}`;
}
