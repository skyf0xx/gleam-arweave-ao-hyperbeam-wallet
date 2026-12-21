import { AO_MU_SIGNERS } from "../arweave/graphql";
import { tokenMetadataFromTags } from "../arweave/token-metadata";
import type { TokenMetadata } from "../models/token-metadata";
import { withRequestTimeout } from "../models/http";
import { createAssetScanner } from "./asset-scan";
import { userErrorMessage } from "../models/user-errors";
import { tagValue } from "../models/tag";

export interface DiscoverTokensOptions {
  address: string;
  gatewayUrl: string;
  fetchImpl?: typeof fetch;
  maxPages?: number;
  maxCandidates?: number;
  concurrency?: number;
  budgetMs?: number;
  /**
   * Called with the L1-scheduled tokens as soon as their scan finishes,
   * ahead of the Credit-Notice scan, which can take up to 20 seconds.
   */
  onL1Tokens?: (tokens: TokenMetadata[]) => Promise<void>;
}

const DEFAULTS = { maxPages: 2, maxCandidates: 50, concurrency: 4, budgetMs: 20_000 };
const DESCRIPTOR_BUDGET_MS = 15_000;

/**
 * The fungible tokens an address has on-chain history with, from the
 * gateway alone. This never reads a balance.
 *
 * - L1-scheduled tokens: transfers naming the address as recipient,
 *   market orders it placed, and tokens it was the initial holder of.
 *   Each candidate's spawn tags must classify it as a fungible token
 *   process, so collectibles and unrelated processes drop out.
 * - Legacy tokens: the source process of every Credit-Notice a known MU
 *   wallet pushed to the address. The MU's signature only proves some
 *   process sent the notice, not that it's a real token. The MU
 *   forwards whatever a process gives it.
 *
 * Nothing here is trusted. Ticker, name, denomination and balance all
 * come from the process itself, so anyone can spawn one that credits
 * this wallet and calls itself "USDC". Callers show results as
 * unverified, never price them, and drop any that impersonate a
 * registry token.
 *
 * Returns the spawn-tag metadata for each, for the caller to cache. A
 * legacy token's ticker and denomination are usually set in code
 * rather than tagged, so they may still come back null here. Whether
 * the wallet still holds anything is left to the caller's own balance
 * read. Throws only if the gateway can't be queried at all.
 */
export async function discoverTokens(options: DiscoverTokensOptions): Promise<TokenMetadata[]> {
  const { address, gatewayUrl } = options;
  const maxCandidates = options.maxCandidates ?? DEFAULTS.maxCandidates;
  const scanner = (budgetMs: number) =>
    createAssetScanner({
      gatewayUrl,
      fetchImpl: withRequestTimeout(options.fetchImpl ?? fetch),
      maxPages: options.maxPages ?? DEFAULTS.maxPages,
      concurrency: options.concurrency ?? DEFAULTS.concurrency,
      deadline: Date.now() + budgetMs,
      describe: (gateway, detail) => userErrorMessage("tokenLookupFailed", { gateway, detail }),
    });
  const { scan, scanMany } = scanner(options.budgetMs ?? DEFAULTS.budgetMs);

  const classify = async (ids: string[], legacyIds: ReadonlySet<string>): Promise<TokenMetadata[]> => {
    // Runs on its own budget. A slow Credit-Notice scan can take 15
    // seconds or more, and shouldn't leave found candidates unclassified.
    const descriptors = await scanner(DESCRIPTOR_BUDGET_MS).fetchTags(ids);
    const found: TokenMetadata[] = [];
    for (const id of ids) {
      const tags = descriptors.get(id);
      if (!tags) continue;
      const metadata = tokenMetadataFromTags(id, tags);
      const fungibleHyperBeam = metadata.transport === "l1" && metadata.assetClass === "fungible";
      const legacyToken = metadata.transport === "mu" && legacyIds.has(id);
      if (fungibleHyperBeam || legacyToken) found.push(metadata);
    }
    return found;
  };

  const legacyScan = Promise.allSettled([
    scan(
      {
        tags: [
          { name: "Data-Protocol", values: ["ao"] },
          { name: "Action", values: ["Credit-Notice"] },
        ],
        owners: [...AO_MU_SIGNERS],
        recipients: [address],
      },
      // Checked again here: a gateway that ignored the owner filter
      // could let through a notice no MU actually signed.
      (node) =>
        node.owner && AO_MU_SIGNERS.includes(node.owner.address)
          ? tagValue(node.tags, "From-Process")
          : null,
    ),
  ]);
  const l1Settled = await Promise.allSettled([
    scanMany([
      {
        filter: {
          tags: [
            { name: "action", values: ["transfer"] },
            { name: "recipient", values: [address] },
          ],
        },
        pick: (node) => node.recipient,
      },
      { filter: { tags: [{ name: "action", values: ["register-interest", "make-offer"] }], owners: [address] }, pick: (node) => node.recipient },
      { filter: { tags: [{ name: "initial-holder", values: [address] }] } },
    ]).then((lists) => lists.flat()),
  ]);
  const l1Ids = [...new Set(l1Settled.flatMap((result) => (result.status === "fulfilled" ? result.value : [])))];
  if (options.onL1Tokens && l1Ids.length > 0) {
    try {
      await options.onL1Tokens(await classify(l1Ids.slice(0, maxCandidates), new Set()));
    } catch {
      // These are early results. The full pass below classifies them again.
    }
  }

  const settled = [...l1Settled, ...(await legacyScan)];
  if (settled.every((result) => result.status === "rejected")) {
    throw (settled[0] as PromiseRejectedResult).reason;
  }
  const [legacyResult] = settled.slice(-1);
  const legacyIds = new Set(legacyResult?.status === "fulfilled" ? legacyResult.value : []);
  const candidates = [...new Set([...l1Ids, ...legacyIds])].slice(0, maxCandidates);
  if (candidates.length === 0) return [];
  return classify(candidates, legacyIds);
}
