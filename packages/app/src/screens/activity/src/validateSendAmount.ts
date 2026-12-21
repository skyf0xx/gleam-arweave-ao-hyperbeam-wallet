import type { TokenBalance } from "@gleam/core";
import { currentLocale, t } from "../../../i18n";
import { localizeAmount } from "../../main-screen/src/formatTokenAmount";
import { formatWinstonAsAr } from "../../main-screen/src/formatWinston";
import type { WalletBalances } from "./useBalances";

/**
 * Client-side "insufficient balance" gate; never throws, since an amount
 * too high is expected user input, not an exceptional state. The actual
 * send still goes through the backend, which is the authoritative check.
 *
 * An unloaded balance or fee returns `null` (no error) rather than
 * blocking, since blocking would misrepresent "unknown" as "insufficient".
 *
 * `arFeeAtomic` (AR path only, since AO token sends have no sender-side
 * fee) is added to `amountAtomic` before comparing: a send that spends
 * the whole balance still needs the fee on top. `feeIsNewAddress` says
 * the fee is large because the gateway added its new-wallet fee.
 */
export function validateSendAmount(
  amountAtomic: string,
  token: TokenBalance | null,
  balances: WalletBalances | undefined,
  arFeeAtomic?: string,
  feeIsNewAddress = false,
): string | null {
  if (!balances) return null;

  const available =
    token === null ? balances.arBalance : balances.tokenBalances.find((t) => t.processId === token.processId)?.quantity;

  if (available === undefined) return null;

  try {
    if (BigInt(amountAtomic) > BigInt(available)) {
      return t("activity.overBalance");
    }
    if (token === null && arFeeAtomic !== undefined && BigInt(amountAtomic) + BigInt(arFeeAtomic) > BigInt(available)) {
      const fee = `${localizeAmount(formatWinstonAsAr(arFeeAtomic, 12), currentLocale())} AR`;
      return feeIsNewAddress
        ? t("activity.overBalanceWithFeeNewAddress", { fee })
        : t("activity.overBalanceWithFee", { fee });
    }
  } catch {
    return null;
  }

  return null;
}
