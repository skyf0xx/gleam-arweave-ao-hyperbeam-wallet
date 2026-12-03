import { trimTrailingSlashes } from "../models/network";
import { tagValue } from "../models/tag";
import { aoReplySchema } from "./reply-schema";
/**
 * Resolves what happened to an AO `Transfer` message after the Messenger
 * Unit accepted it, by reading the process's evaluated result from the
 * legacynet Compute Unit.
 *
 * MU acceptance (`ao/transfer.ts`) only means the message was scheduled.
 * The token process can still reject it — most commonly insufficient
 * balance — by replying with a `Transfer-Error` message, or its handler
 * can throw, surfacing as the result's `Error` field. It can also ignore
 * the message and reply nothing. None of these shows up as a tag on the
 * sent message itself, so the gateway index alone can't tell a rejected
 * transfer from an executed one.
 *
 * Only the `Debit-Notice` a token sends the sender once it has moved the
 * balance confirms a transfer, as the AO token's integration guide
 * (permaweb/ao-token-docs) defines success.
 */
export const AO_LEGACY_CU_URL = "https://cu.ao-testnet.xyz";

const RESULT_TIMEOUT_MS = 15_000;

export type AoTransferOutcome =
  | { status: "confirmed" }
  | { status: "failed"; error: string }
  /** The CU hasn't evaluated the message, couldn't be reached, or the result has no Debit-Notice yet — check again later. */
  | { status: "pending" };

export async function getTransferOutcome(
  messageId: string,
  processId: string,
  cuUrl: string = AO_LEGACY_CU_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<AoTransferOutcome> {
  const url = `${trimTrailingSlashes(cuUrl)}/result/${messageId}?process-id=${encodeURIComponent(processId)}`;

  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(RESULT_TIMEOUT_MS),
    });
  } catch {
    return { status: "pending" };
  }
  if (!response.ok) return { status: "pending" };

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    return { status: "pending" };
  }

  return readOutcome(body);
}

/**
 * Failed on the result's top-level `Error` (a handler that threw) or a
 * `Transfer-Error` reply among its outgoing `Messages`, confirmed on a
 * `Debit-Notice`, and pending on anything else.
 */
function readOutcome(body: unknown): AoTransferOutcome {
  const { error, messages } = aoReplySchema.parse(body);
  if (error) return { status: "failed", error: typeof error === "string" ? error : JSON.stringify(error) };

  const actions = messages.map(({ tags }) => tagValue(tags, "Action"));
  const rejection = messages.find((_, index) => actions[index] === "Transfer-Error");
  if (rejection) {
    return { status: "failed", error: tagValue(rejection.tags, "Error") ?? "The token process rejected the transfer." };
  }
  return actions.includes("Debit-Notice") ? { status: "confirmed" } : { status: "pending" };
}
