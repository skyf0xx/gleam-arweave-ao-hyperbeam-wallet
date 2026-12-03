import { OptionRow } from "@gleam/ui/src/primitives/option-list.tsx";
import { ExistingWalletOptions, type ExistingWalletOptionsProps } from "./ExistingWallet";
import { OptionScreen } from "./OptionScreen";
import { useT } from "../../../i18n";

/**
 * Start of the add-wallet flow from the wallet switcher. Whoever lands
 * here already uses Gleam and chose to add a wallet, so creating one sits
 * in the same list as the ways to bring one in, without Welcome's
 * new-or-existing step or its brand hero.
 */
export interface AddWalletStartProps extends ExistingWalletOptionsProps {
  onBack: () => void;
  onCreate: () => void;
}

export function AddWalletStart({ onBack, onCreate, ...existing }: AddWalletStartProps) {
  const t = useT();
  return (
    <OptionScreen title={t("onboarding.addWallet")} onBack={onBack}>
      <OptionRow title={t("onboarding.createWallet")} description={t("onboarding.createOptionHint")} onClick={onCreate} />
      <ExistingWalletOptions {...existing} />
    </OptionScreen>
  );
}
