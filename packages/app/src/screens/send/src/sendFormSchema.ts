import { z } from "zod";
import { isValidArweaveAddress } from "@gleam/core";
import { t } from "../../../i18n";

// Balance-sufficiency is deliberately not part of this schema — it depends
// on the async `useBalances` query cache, not on the raw input alone, and
// stays in `validateSendAmount.ts`.

export const recipientSchema = z
  .string()
  .trim()
  .refine(isValidArweaveAddress, { error: () => t("send.addressIncomplete") });

const AMOUNT_SHAPE = /^\d+(\.\d+)?$/;

export function amountSchema(denomination: number) {
  return z
    .string()
    .trim()
    .regex(AMOUNT_SHAPE, { error: () => t("send.invalidAmount") })
    .refine((value) => !/^0+(\.0+)?$/.test(value), { error: () => t("send.amountPositive") })
    .refine((value) => {
      const fraction = value.split(".")[1];
      return fraction === undefined || fraction.length <= denomination;
    }, { error: () => (denomination === 1 ? t("send.oneDecimal") : t("send.manyDecimals", { count: denomination })) });
}

export type RecipientValidation = z.infer<typeof recipientSchema>;

export function firstIssueMessage(error: z.ZodError, fallback: string): string {
  return error.issues[0]?.message ?? fallback;
}
