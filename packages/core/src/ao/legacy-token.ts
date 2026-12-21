import { AO_LEGACY_CU_URL } from "./result";
import { userErrorMessage } from "../models/user-errors";
import { trimTrailingSlashes } from "../models/network";
import { tagValue, type Tag } from "../models/tag";
import { atomicString } from "../models/balance";
import { aoReplySchema } from "./reply-schema";

// Read-only queries to a legacynet token process through a dry run,
// which evaluates an unsigned message against current state without
// scheduling anything. Used when no HyperBEAM peer will serve the process.
const DRY_RUN_TIMEOUT_MS = 15_000;

export interface LegacyTokenInfo {
  name: string | null;
  ticker: string | null;
  denomination: number | null;
  logo: string | null;
}

async function dryRun(processId: string, tags: Tag[], cuUrl: string, fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(`${trimTrailingSlashes(cuUrl)}/dry-run?process-id=${encodeURIComponent(processId)}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    // Id and Owner are placeholders. A dry run is never signed or scheduled.
    body: JSON.stringify({
      Id: "1234",
      Owner: "1234",
      Target: processId,
      Data: "1234",
      Tags: [...tags, { name: "Data-Protocol", value: "ao" }, { name: "Type", value: "Message" }, { name: "Variant", value: "ao.TN.1" }],
    }),
    signal: AbortSignal.timeout(DRY_RUN_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(userErrorMessage("computeUnitFailed", { status: response.status }));
  return response.json();
}

function atomic(value: unknown): string | null {
  return atomicString(typeof value === "string" ? value.trim() : value);
}

export async function readLegacyTokenBalance(
  processId: string,
  address: string,
  cuUrl: string = AO_LEGACY_CU_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const body = await dryRun(
    processId,
    [
      { name: "Action", value: "Balance" },
      { name: "Recipient", value: address },
    ],
    cuUrl,
    fetchImpl,
  );
  for (const message of aoReplySchema.parse(body).messages) {
    const fromData = atomic(message.data);
    if (fromData !== null) return fromData;
    const fromTag = atomic(tagValue(message.tags, "Balance"));
    if (fromTag !== null) return fromTag;
  }
  throw new Error(userErrorMessage("tokenNoBalanceReply"));
}

// Legacy processes set their name, ticker, denomination and logo in
// Lua code. Their spawn tags usually don't carry these, so read them
// from the process's Info handler instead.
export async function readLegacyTokenInfo(
  processId: string,
  cuUrl: string = AO_LEGACY_CU_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<LegacyTokenInfo> {
  const body = await dryRun(processId, [{ name: "Action", value: "Info" }], cuUrl, fetchImpl);
  for (const { tags } of aoReplySchema.parse(body).messages) {
    const value = (name: string) => tagValue(tags, name, { anyCase: true })?.trim() || null;
    const ticker = value("ticker");
    const name = value("name");
    if (ticker === null && name === null) continue;
    const denomination = value("denomination");
    return {
      name,
      ticker,
      denomination: denomination !== null && /^\d{1,2}$/.test(denomination) ? Number(denomination) : null,
      logo: value("logo"),
    };
  }
  throw new Error(userErrorMessage("tokenNoInfo"));
}
