import { trimTrailingSlashes } from "../models/network";
import { tagValue } from "../models/tag";
import { aoReplySchema } from "./reply-schema";
/**
 * Resolves what happened to an AO transfer message after the Messenger
 * Unit accepts it, by reading the process's result from the legacy
 * Compute Unit.
 *
 * The MU accepting a message only means it was scheduled. The token
 * process can still reject it, most often for low balance, by replying
 * with a `Transfer-Error` message. Its handler can also throw, which
 * shows up in the result's error field. Or it can ignore the message
 * and reply with nothing. None of this shows up as a tag on the sent
 * message, so the gateway index alone can't tell a rejected transfer
 * from a completed one.
 *
 * Only a `Debit-Notice`, sent once the token has actually moved the
 * balance, counts as a confirmed transfer.
 */
export const AO_LEGACY_CU_URL = "https://cu.ao-testnet.xyz";

const RESULT_TIMEOUT_MS = 15_000;

export type AoTransferOutcome =
  | { status: "confirmed" }
  | { status: "failed"; error: string }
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
 * Failed on a top-level error (a handler that threw) or a
 * `Transfer-Error` reply among the outgoing messages. Confirmed on a
 * `Debit-Notice`. Pending on anything else.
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
