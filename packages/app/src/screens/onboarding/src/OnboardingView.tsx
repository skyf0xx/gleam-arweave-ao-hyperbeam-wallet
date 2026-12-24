import { useState } from "react";
import { readSecurityPhrase, type RuntimePort, type WalletSource, type WalletSummary } from "@gleam/core";
import type { ConnectTarget } from "../../../app-platform/types";
import {
  downloadKeyfile,
  keyfileDownloadError,
  type RequestDownloadsPermission,
} from "../../../keyfile/download";
import { Welcome } from "./Welcome";
import { CreatePassword } from "./CreatePassword";
import { Backup } from "./Backup";
import { Import } from "./Import";
import { ConfirmWallet } from "./ConfirmWallet";
import { ImportPhrase } from "./ImportPhrase";
import { sourceOf, type PhraseCandidates } from "./phrase-candidates";
import { AddWalletStart } from "./AddWalletStart";
import { ExistingWallet } from "./ExistingWallet";
import { ImportChoice } from "./ImportChoice";
import { HardwareChoice } from "./HardwareChoice";
import { hardwareChoices } from "../../../app-platform/hardware";
import { RestoreBackup } from "./RestoreBackup";
import { backupAccountName } from "../../backup/index.tsx";
import { ConnectDevice } from "./ConnectDevice";
import { WatchAddress } from "./WatchAddress";
import { usePlatform } from "../../../app-platform/context";
import { VaultPassword } from "./VaultPassword";
import { randomDefaultWalletName } from "./default-wallet-name";
import { ClaimStep, type ClaimPhase } from "./ClaimStep";
import { FoundingRevealScreen } from "./FoundingReveal";
import { SecurityPhraseStep } from "./SecurityPhraseStep";
import { t as translate, useT } from "../../../i18n";
import { errorText } from "../../../i18n/errors";
import { useBackupRestore } from "./useBackupRestore";
import { useNewPhrase } from "./useNewPhrase";
import { useAirgapMode } from "../../airgap/index.tsx";

/**
 * Onboarding view module (`screens/onboarding/`) — a folder, not
 * a registered WXT entrypoint; the popup is one entrypoint with a
 * validated view-name string, and `App.tsx` imports `OnboardingView` and
 * mounts it when its view-switch selects `"onboarding"`.
 *
 * Internal step state only — no router, even one level down inside a
 * single view.
 */
type Step =
  | { kind: "welcome" }
  | { kind: "existing" }
  | { kind: "choose-import" }
  | { kind: "choose-hardware" }
  // `passkeys` are the ones the backup lists that this device can prompt for.
  | { kind: "restore"; account: string; passkeys: { credentialId: string; prfSalt: string }[] }
  | { kind: "create-password" }
  // The password is kept only until the first download attempt resolves,
  // so the background can decrypt the keyfile when the user saves it. The
  // words are kept only for this step, the one time Gleam can show them.
  | { kind: "backup"; password: string | null; wallet: WalletSummary; words: readonly string[] }
  | { kind: "import" }
  | { kind: "import-phrase" }
  // `from` is the screen Back returns to.
  | { kind: "confirm-wallet"; candidates: PhraseCandidates; picked?: WalletSource }
  | { kind: "import-password"; jwk: unknown; source?: WalletSource; back: Step }
  | { kind: "connect-device"; device: ConnectTarget }
  | { kind: "watch" }
  | { kind: "security-phrase"; wallet: WalletSummary }
  | { kind: "claim"; wallet: WalletSummary }
  | { kind: "reveal"; wallet: WalletSummary; inviteCode: string };

export interface OnboardingViewProps {
  runtime: RuntimePort;
  onComplete: () => void;
  /**
   * `"add-wallet"` adds a wallet to an existing vault: it starts from the
   * wallet switcher instead of the welcome screen and asks for the current
   * vault password instead of setting one.
   */
  mode?: "first-run" | "add-wallet";
  /**
   * Add-wallet only: false when every wallet so far is a hardware or watch wallet.
   * The vault has no password yet, so the new keyfile wallet sets one.
   */
  vaultHasPassword?: boolean;
  /** Leaves the add-wallet flow from its first screen. */
  onCancel?: () => void;
  /**
   * Ends the flow on the Gleam Points claim step (and, for `founding`, the
   * founding reveal) before `onComplete`. Without it the flow ends at
   * backup or import.
   */
  claim?: ClaimPhase;
  /** Opens the Keystone connect page. Defaults to the platform's connect view or page. */
  onConnectKeystone?: () => void;
  /** Opens the Ledger connect page. Defaults to the platform's connect view or page. */
  onConnectLedger?: () => void;
  /** Asks for the optional `downloads` permission from the Download click. */
  requestDownloadPermission?: RequestDownloadsPermission;
}



export function OnboardingView({ runtime, onComplete, mode = "first-run", vaultHasPassword = true, onCancel, claim: claimPhase, onConnectKeystone, onConnectLedger, requestDownloadPermission }: OnboardingViewProps) {
  const t = useT();
  const { hardwareWallets, downloads, capabilities } = usePlatform();
  const [step, setStep] = useState<Step>({ kind: "welcome" });
  const connectDevice = (device: ConnectTarget) => {
    if (hardwareWallets.connectViews[device]) setStep({ kind: "connect-device", device });
    else void hardwareWallets.openConnectPage(device);
  };
  const connectKeystone = onConnectKeystone ?? (() => connectDevice("keystone"));
  const connectLedger = onConnectLedger ?? (() => connectDevice("ledger"));
  const connect = (device: ConnectTarget) => {
    if (device === "keystone") connectKeystone();
    else if (device === "ledger") connectLedger();
    else connectDevice(device);
  };
  const requestPermission = requestDownloadPermission ?? downloads.requestPermission;
  const addingWallet = mode === "add-wallet";
  // The list of ways in: the add-wallet start, or first run's "I already have a wallet".
  const start: Step = { kind: addingWallet ? "welcome" : "existing" };
  // Airgap mode hides every step that needs the network or a device that can't sign here.
  // Until the setting loads it counts as on, so nothing that fetches is offered.
  const airgapped = useAirgapMode(runtime, capabilities.airgapMode) !== false;
  const claim = airgapped ? undefined : claimPhase;
  const askVaultPassword = addingWallet && vaultHasPassword;
  const newPhrase = useNewPhrase();
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string>();
  const [backup, setBackup] = useState<{ downloading: boolean; savedAs: string | null; error: string | null }>({
    downloading: false,
    savedAs: null,
    error: null,
  });

  // A first run can restore from wherever this shell keeps a vault backup.
  const restoreAccount = !addingWallet && capabilities.cloudBackup ? backupAccountName(capabilities.cloudBackup) : null;
  const restore = useBackupRestore({
    runtime,
    account: restoreAccount,
    onFound: (passkeys) => setStep({ kind: "restore", account: restoreAccount!, passkeys }),
    onResume: () => setStep({ kind: "existing" }),
    onComplete,
  });

  const proceed = (wallet: WalletSummary) => {
    if (claim) setStep({ kind: "claim", wallet });
    else onComplete();
  };

  // The wallet that sets the password also picks the security phrase, unless one survives
  // from before a reset. If the phrase can't be read, onboarding still
  // finishes; it can be set later in Lock & unlock.
  const finish = (wallet: WalletSummary) => {
    if (askVaultPassword) return proceed(wallet);
    runtime.send<void, unknown>({ type: "getSecurityPhrase", payload: undefined }).then(
      (raw) => (readSecurityPhrase(raw) ? proceed(wallet) : setStep({ kind: "security-phrase", wallet })),
      () => proceed(wallet),
    );
  };

  // Recorded as soon as the wallet exists, so closing the popup anywhere
  // after this (backup, a link on the claim step) still brings the claim
  // step back on the home screen.
  const markClaimPending = async (wallet: WalletSummary) => {
    if (!claim) return;
    await runtime
      .send<{ walletId: string; pending: boolean }, void>({
        type: "setPointsClaimPending",
        payload: { walletId: wallet.id, pending: true },
      })
      .catch(() => {});
  };

  const saveKeyfileWallet = async (jwk: unknown, password: string, source?: WalletSource) => {
    const summary = await runtime.send<{ jwk: unknown; name: string; password: string; source?: WalletSource }, WalletSummary>({
      type: "importWallet",
      payload: { jwk, name: randomDefaultWalletName(), password, ...(source ? { source } : {}) },
    });
    await markClaimPending(summary);
    return summary;
  };

  const startCreating = () => {
    // The password step waits for it and reports a failure.
    newPhrase.create().catch(() => {});
    setStep({ kind: "create-password" });
  };

  const stopCreating = () => {
    newPhrase.drop();
    setServerError(undefined);
    setStep({ kind: "welcome" });
  };

  const handleCreatePassword = async (password: string) => {
    setSubmitting(true);
    setServerError(undefined);
    try {
      const phrase = await newPhrase.create().catch(() => null);
      if (!phrase) return setServerError(translate("onboarding.phraseCreateFailed"));
      const { scheme, account, jwk, address } = phrase.wallet;
      const wallet = await saveKeyfileWallet(jwk, password, { scheme, account, seed: address });
      newPhrase.drop();
      setStep({ kind: "backup", password, wallet, words: phrase.words });
    } catch (error) {
      setServerError(errorText(error));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadKeyfile = async (wallet: WalletSummary, password: string) => {
    setBackup((current) => ({ ...current, downloading: true, error: null }));
    let result: Awaited<ReturnType<typeof downloadKeyfile>> | null = null;
    let error: string | null = null;
    try {
      result = await downloadKeyfile(runtime, { walletId: wallet.id, password }, requestPermission);
    } catch (caught) {
      error = errorText(caught);
    }
    if (result?.ok) {
      setStep((current) => (current.kind === "backup" ? { ...current, password: null } : current));
      setBackup({ downloading: false, savedAs: result.filename, error: null });
      return;
    }
    // A closed save dialog or a declined permission is worth retrying here,
    // so the password is kept until a save succeeds or onboarding moves on.
    const reason = result ? keyfileDownloadError(result) : error;
    setBackup({
      downloading: false,
      savedAs: null,
      error: translate("onboarding.backupFailed", { reason: reason ?? translate("onboarding.keyfileNotSaved") }),
    });
  };

  const handleImportPassword = async (jwk: unknown, password: string, source?: WalletSource) => {
    setSubmitting(true);
    setServerError(undefined);
    try {
      finish(await saveKeyfileWallet(jwk, password, source));
    } catch (error) {
      setServerError(errorText(error));
    } finally {
      setSubmitting(false);
    }
  };

  // Blank for the moment it takes to read, rather than flashing Welcome before the restore step.
  if (restore.resuming) return null;

  switch (step.kind) {
    case "welcome":
      if (addingWallet) {
        return (
          <AddWalletStart
            onBack={() => onCancel?.()}
            onCreate={startCreating}
            onChooseImport={() => setStep({ kind: "choose-import" })}
            onChooseHardware={() => setStep({ kind: "choose-hardware" })}
            onConnect={connect}
            onWatch={() => setStep({ kind: "watch" })}
            airgapped={airgapped}
          />
        );
      }
      return (
        <Welcome
          onCreate={startCreating}
          onExisting={() => setStep({ kind: "existing" })}
        />
      );

    case "existing":
      return (
        <ExistingWallet
          onBack={() => setStep({ kind: "welcome" })}
          onChooseImport={() => setStep({ kind: "choose-import" })}
          onChooseHardware={() => setStep({ kind: "choose-hardware" })}
          onConnect={connect}
          onWatch={() => setStep({ kind: "watch" })}
          airgapped={airgapped}
          restore={
            restoreAccount && !airgapped
              ? {
                  account: restoreAccount,
                  onRestore: restore.find,
                  busy: restore.busy,
                  error: restore.error,
                }
              : undefined
          }
        />
      );

    case "choose-import":
      return (
        <ImportChoice
          onBack={() => setStep(start)}
          onImportPhrase={() => setStep({ kind: "import-phrase" })}
          onImport={() => setStep({ kind: "import" })}
        />
      );

    case "choose-hardware":
      return <HardwareChoice onBack={() => setStep(start)} onConnect={connect} />;

    case "restore":
      return (
        <RestoreBackup
          account={step.account}
          onBack={() => {
            restore.leave();
            setStep({ kind: "existing" });
          }}
          onSubmit={restore.withPassword}
          onUsePasskey={step.passkeys.length > 0 ? () => restore.withPasskey(step.passkeys) : undefined}
          passkeyBusy={restore.passkeyBusy}
          submitting={restore.busy}
          serverError={restore.error}
        />
      );

    case "watch":
      return (
        <WatchAddress
          runtime={runtime}
          onBack={() => setStep(start)}
          // A watch wallet can't sign, so it skips the Points claim, which needs a signature.
          onAdded={onComplete}
        />
      );

    case "create-password":
      if (askVaultPassword) {
        return (
          <VaultPassword
            title={t("onboarding.createWallet")}
            onBack={stopCreating}
            onSubmit={(password) => void handleCreatePassword(password)}
            submitting={submitting}
            serverError={serverError}
          />
        );
      }
      return (
        <CreatePassword
          onBack={stopCreating}
          onSubmit={handleCreatePassword}
          submitting={submitting}
          serverError={serverError}
        />
      );

    case "backup":
      return (
        <Backup
          words={step.words}
          // The wallet already exists by this step, so going back to the
          // start would only offer to create another one. Back finishes
          // like Continue does, so the claim step still shows.
          onBack={() => finish(step.wallet)}
          onDownload={() => {
            if (step.password !== null) void handleDownloadKeyfile(step.wallet, step.password);
          }}
          canDownload={step.password !== null}
          downloading={backup.downloading}
          savedAs={backup.savedAs}
          downloadError={backup.error}
          onContinue={() => finish(step.wallet)}
        />
      );

    case "import":
      return (
        <Import
          onBack={() => setStep({ kind: "choose-import" })}
          onValidJWK={(jwk) => setStep({ kind: "import-password", jwk, back: { kind: "import" } })}
        />
      );

    case "import-phrase":
      return (
        <ImportPhrase
          onBack={() => setStep({ kind: "choose-import" })}
          onDerived={(candidates) => setStep({ kind: "confirm-wallet", candidates })}
        />
      );

    case "confirm-wallet":
      return (
        <ConfirmWallet
          runtime={runtime}
          candidates={step.candidates}
          initialChoice={step.picked?.scheme}
          initialWalletNumber={step.picked?.scheme === "standard-seeds" ? step.picked.account : undefined}
          onBack={() => setStep({ kind: "import-phrase" })}
          onConfirm={(candidate) => {
            const source = sourceOf(candidate, step.candidates);
            setStep({
              kind: "import-password",
              jwk: candidate.jwk,
              source,
              // Back returns to the choice, so the phrase and other keyfile stay in memory until the import ends.
              back: { ...step, picked: source },
            });
          }}
        />
      );

    case "connect-device":
      return (
        <ConnectDevice
          device={step.device}
          runtime={runtime}
          // A shell with one device lists it on the start screen, not its own.
          onBack={() => setStep(hardwareChoices(capabilities).length > 1 ? { kind: "choose-hardware" } : start)}
          onConnected={onComplete}
        />
      );

    case "import-password":
      if (askVaultPassword) {
        return (
          <VaultPassword
            title={t("onboarding.importWallet")}
            onBack={() => setStep(step.back)}
            onSubmit={(password) => void handleImportPassword(step.jwk, password, step.source)}
            submitting={submitting}
            serverError={serverError}
          />
        );
      }
      return (
        <CreatePassword
          title={t("onboarding.importWallet")}
          onBack={() => setStep(step.back)}
          onSubmit={(password) => handleImportPassword(step.jwk, password, step.source)}
          submitting={submitting}
          serverError={serverError}
        />
      );

    case "security-phrase":
      return <SecurityPhraseStep runtime={runtime} onDone={() => proceed(step.wallet)} />;

    case "claim":
      return (
        <ClaimStep
          runtime={runtime}
          walletId={step.wallet.id}
          onClaimed={(membership) =>
            claim === "founding"
              ? setStep({ kind: "reveal", wallet: step.wallet, inviteCode: membership.inviteCode })
              : onComplete()
          }
          onSkip={onComplete}
        />
      );

    case "reveal":
      return (
        <FoundingRevealScreen
          runtime={runtime}
          walletId={step.wallet.id}
          address={step.wallet.address}
          inviteCode={step.inviteCode}
          onDone={onComplete}
        />
      );
  }
}
