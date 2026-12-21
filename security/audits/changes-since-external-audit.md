# Changes since the external audit

Kann Audits reviewed Gleam at `c0c2301` (v2.1.0); see
[external/](external/README.md). This file lists every
[security surface](../surface.txt) file changed since then, under the
release audit that reviewed the change. It is the scope of any later
external review: a file listed here has changed since Kann saw it.

Each release audit adds a section for its version, with the surface files
changed in its range (`previous..commit`), tier first. A file appears
under every release that changed it.

## v2.2.0 ([audit](v2.2.0.md))

- 1 `packages/app/src/screens/airgap/src/AirgapPairView.airgap.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/AddWalletStart.tsx`
- 1 `packages/app/src/screens/onboarding/src/ExistingWallet.onboarding.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/ExistingWallet.tsx`
- 1 `packages/app/src/screens/onboarding/src/HardwareChoice.onboarding.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/HardwareChoice.tsx`
- 1 `packages/app/src/screens/onboarding/src/ImportChoice.onboarding.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/ImportChoice.tsx`
- 1 `packages/app/src/screens/onboarding/src/OnboardingView.airgap.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/OnboardingView.onboarding.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/OnboardingView.restore.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/OnboardingView.tsx`
- 1 `packages/app/src/screens/onboarding/src/OptionScreen.tsx`
- 1 `packages/app/src/screens/onboarding/src/useBackupRestore.ts`
- 1 `packages/app/src/screens/onboarding/src/WatchAddress.onboarding.test.tsx`
- 1 `packages/runtime/src/handlers/backup-merge.ts`
- 1 `packages/runtime/src/handlers/backup.ts`
- 1 `packages/runtime/src/handlers/keyless-wallets.ts`
- 2 `apps/extension/entrypoints/connect/src/ConnectView.keystone.test.tsx`
- 2 `packages/keystone/src/KeystoneConnectView.keystone.test.tsx`
- 2 `packages/keystone/src/KeystonePanel.approval.test.tsx`
- 3 `apps/extension/entrypoints/background/index.ts`
- 3 `packages/app/src/screens/browser/src/address.ts`
- 3 `packages/app/src/screens/browser/src/AddressBar.tsx`
- 3 `packages/app/src/screens/browser/src/BrowserView.tsx`
- 3 `packages/core/src/models/network.ts`
- 3 `packages/provider/src/install.provider.test.ts`
- 3 `packages/provider/src/install.ts`
- 3 `packages/provider/src/permaweb-slot.ts`
- 3 `packages/provider/src/provider.provider.test.ts`
- 3 `packages/provider/src/provider.ts`
- 3 `packages/runtime/src/create-runtime.ts`
- 3 `packages/runtime/src/dispatch/methods.ts`
- 3 `packages/runtime/src/handlers/provider.ts`
- 3 `packages/runtime/src/handlers/site-wallet.ts`
- 3 `packages/runtime/src/same-site.ts`
- 3 `packages/runtime/src/site-events.ts`
- 4 `apps/extension/src/popup-window.ts`
- 4 `packages/app/src/approval/ApprovalRoot.approval.test.tsx`
- 4 `packages/app/src/approval/ConnectionRequestScreen.approval.test.tsx`
- 4 `packages/app/src/hostname.ts`
- 4 `packages/app/src/i18n/messages/airgap.ts`
- 4 `packages/app/src/i18n/messages/approval.ts`
- 4 `packages/app/src/i18n/messages/common.ts`
- 4 `packages/app/src/i18n/messages/extension.ts`
- 4 `packages/app/src/i18n/messages/onboarding.ts`
- 4 `packages/app/src/i18n/messages/site-wallet.ts`
- 4 `packages/app/src/i18n/messages/wallet-detail.ts`
- 5 `.github/CODEOWNERS`
- 5 `apps/extension/package.json`
- 5 `apps/mobile/ios/App/App.xcodeproj/project.pbxproj`
- 5 `apps/mobile/package.json`
- 5 `pnpm-lock.yaml`
- 5 `scripts/bundle-allowlists.mjs`
- 5 `scripts/scan/start.scan.test.ts`
- 5 `scripts/scan/start.ts`
- 5 `security/surface-exempt.txt`
- 5 `security/surface.txt`

## v2.3.0 ([audit](v2.3.0.md))

- 1 `packages/app/src/query-cache/persistence.query-cache.test.tsx`
- 1 `packages/app/src/query-cache/persistence.tsx`
- 1 `packages/app/src/screens/airgap/src/AirgapReview.tsx`
- 1 `packages/app/src/screens/airgap/src/AirgapSignView.airgap.test.tsx`
- 1 `packages/app/src/screens/wallet-detail/src/WalletDetailView.tsx`
- 1 `packages/runtime/src/handlers/backup.ts`
- 1 `packages/runtime/src/handlers/key-session.ts`
- 1 `packages/runtime/src/handlers/wallet-lifecycle.ts`
- 2 `packages/runtime/src/handlers/airgap-sign.ts`
- 5 `security/surface-exempt.txt`

## v2.3.1 ([audit](v2.3.1.md))

- 1 `packages/app/src/screens/airgap/src/AirgapPairView.tsx`
- 2 `apps/extension/entrypoints/connect/src/LedgerConnectView.tsx`
- 4 `packages/app/src/approval/AwaitingDeviceView.approval.test.tsx`
- 4 `packages/app/src/approval/SigningApprovalScreen.approval.test.tsx`
- 4 `packages/app/src/transfer-review/review-parts.tsx`
- 4 `packages/ui/src/components/wallet/MemorableAddress.tsx`
- 4 `packages/ui/src/components/wallet/ShortAddress.tsx`
- 5 `.github/CODEOWNERS`
- 5 `apps/extension/package.json`
- 5 `apps/mobile/ios/App/App.xcodeproj/project.pbxproj`
- 5 `apps/mobile/package.json`
- 5 `security/surface.txt`

## v2.3.2 ([audit](v2.3.2.md))

- 1 `packages/app/src/screens/airgap/src/AirgapReview.tsx`
- 1 `packages/app/src/screens/airgap/src/AirgapSignView.airgap.test.tsx`
- 2 `packages/runtime/src/handlers/prepared-check.ts`
- 3 `packages/runtime/src/create-runtime.ts`
- 4 `packages/app/src/approval/AwaitingDeviceView.approval.test.tsx`
- 4 `packages/app/src/i18n/messages/settings-home.ts`
- 4 `packages/app/src/transfer-review/model.transfer-review.test.ts`
- 4 `packages/core/src/models/approval.ts`
- 4 `packages/runtime/src/handlers/token-reads.ts`
- 5 `.github/dependabot.yml`
- 5 `apps/extension/package.json`
- 5 `apps/mobile/ios/App/App.xcodeproj/project.pbxproj`
- 5 `apps/mobile/package.json`
- 5 `osv-scanner.toml`
- 5 `pnpm-lock.yaml`
- 5 `pnpm-workspace.yaml`
- 5 `security/surface-exempt.txt`

## v2.3.3 ([audit](v2.3.3.md))

- 1 `apps/mobile/plugins/cloud-backup/package.json`
- 3 `apps/mobile/plugins/dapp-view/package.json`
- 5 `.github/workflows/codeql.yml`
- 5 `apps/extension/package.json`
- 5 `apps/mobile/android/capacitor.settings.gradle`
- 5 `apps/mobile/ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved`
- 5 `apps/mobile/ios/App/CapApp-SPM/Package.swift`
- 5 `apps/mobile/package.json`
- 5 `package.json`
- 5 `pnpm-lock.yaml`
- 5 `security/surface-exempt.txt`

## v2.4.0 ([audit](v2.4.0.md))

- 3 `packages/app/src/screens/browser/src/address.ts`
- 3 `packages/core/src/arweave/graphql.ts`
- 4 `packages/app/src/approval/ApprovalRoot.approval.test.tsx`
- 4 `packages/app/src/approval/ApprovalRoot.tsx`
- 4 `packages/app/src/approval/ConnectionRequestScreen.approval.test.tsx`
- 4 `packages/app/src/approval/ConnectionRequestScreen.tsx`
- 4 `packages/app/src/transfer-review/review-parts.transfer-review.test.tsx`
- 4 `packages/app/src/transfer-review/review-parts.tsx`
- 4 `packages/core/src/recipients/assess.ts`
- 5 `.github/dependabot.yml`
- 5 `apps/extension/package.json`
- 5 `apps/mobile/ios/App/App.xcodeproj/project.pbxproj`
- 5 `apps/mobile/package.json`
- 5 `osv-scanner.toml`
- 5 `pnpm-lock.yaml`
- 5 `security/surface-exempt.txt`

## v2.4.1 ([audit](v2.4.1.md))

- 3 `packages/app/src/screens/browser/src/address.ts`
- 4 `apps/extension/src/hardware/panels/LedgerPanel.approval.test.tsx`
- 5 `.github/dependabot.yml`
- 5 `.github/workflows/ci.yml`
- 5 `.github/workflows/codeql.yml`
- 5 `.github/workflows/dependabot-automerge.yml`
- 5 `.github/workflows/dependency-review.yml`
- 5 `.github/workflows/mutation.yml`
- 5 `.github/workflows/release.yml`
- 5 `.github/workflows/scorecard.yml`
- 5 `.github/workflows/surface.yml`
- 5 `apps/extension/package.json`
- 5 `apps/mobile/package.json`
- 5 `package.json`
- 5 `pnpm-lock.yaml`
- 5 `pnpm-workspace.yaml`
- 5 `scripts/bundle-allowlists.mjs`

## Unreleased (the next release audit replaces this heading)

- 1 `apps/extension/src/adapters/downloads.ts`
- 1 `apps/extension/src/adapters/offscreen-keyring.ts`
- 1 `apps/extension/src/adapters/session-key-store.ts`
- 1 `apps/extension/src/keyring/file-urls.keyring.test.ts`
- 1 `apps/extension/src/keyring/file-urls.ts`
- 1 `apps/extension/src/keyring/server.keyring.test.ts`
- 1 `apps/extension/src/keyring/server.ts`
- 1 `packages/app/src/screens/airgap/src/AirgapReview.airgap.test.tsx`
- 1 `packages/app/src/screens/airgap/src/AirgapReview.tsx`
- 1 `packages/app/src/screens/onboarding/src/Import.onboarding.test.tsx`
- 1 `packages/app/src/screens/onboarding/src/Import.tsx`
- 1 `packages/app/src/screens/onboarding/src/ImportPhrase.tsx`
- 1 `packages/app/src/screens/onboarding/src/private-input.ts`
- 1 `packages/core/src/backup/file.property.test.ts`
- 1 `packages/core/src/backup/file.ts`
- 1 `packages/core/src/backup/merge.ts`
- 1 `packages/core/src/backup/pull.ts`
- 1 `packages/core/src/backup/select.backup.test.ts`
- 1 `packages/core/src/signer/backup-key.ts`
- 1 `packages/core/src/signer/envelope.signer.test.ts`
- 1 `packages/core/src/signer/envelope.ts`
- 1 `packages/core/src/vault/password-policy.ts`
- 1 `packages/core/src/vault/password-policy.vault.test.ts`
- 1 `packages/runtime/src/handlers/airgap.ts`
- 1 `packages/runtime/src/handlers/backup-state.ts`
- 1 `packages/runtime/src/handlers/wallet-lifecycle.ts`
- 2 `packages/core/src/ao/transfer.ts`
- 2 `packages/runtime/src/handlers/airgap-sign.ts`
- 2 `packages/runtime/src/handlers/prepared-check.ts`
- 3 `apps/extension/entrypoints/background/index.provider-bridge.test.ts`
- 3 `apps/extension/entrypoints/background/index.test.ts`
- 3 `apps/extension/entrypoints/background/index.ts`
- 3 `apps/mobile/plugins/dapp-view/android/src/main/java/app/gleamwallet/dappview/DappWebView.kt`
- 3 `apps/mobile/plugins/dapp-view/ios/Sources/DappViewPlugin/DappWebView.swift`
- 3 `apps/mobile/plugins/dapp-view/src/index.dapp-view.test.ts`
- 3 `packages/app/src/screens/browser/src/address-parts.ts`
- 3 `packages/messaging/src/keyring-protocol.ts`
- 3 `packages/runtime/src/handlers/provider.ts`
- 3 `packages/runtime/src/token-preview.ts`
- 4 `apps/mobile/android/app/src/main/java/app/gleamwallet/OverlayGuardPlugin.java`
- 4 `packages/app/src/approval/AddTokenScreen.approval.test.tsx`
- 4 `packages/app/src/approval/AddTokenScreen.tsx`
- 4 `packages/app/src/approval/ApprovalActions.tsx`
- 4 `packages/app/src/approval/ApprovalRoot.approval.test.tsx`
- 4 `packages/app/src/approval/ApprovalRoot.tsx`
- 4 `packages/app/src/approval/AwaitingDeviceView.tsx`
- 4 `packages/app/src/approval/ScanAttestationScreen.tsx`
- 4 `packages/app/src/approval/SigningApprovalScreen.approval.test.tsx`
- 4 `packages/app/src/i18n/LocalizedRoot.tsx`
- 4 `packages/app/src/i18n/messages/common.ts`
- 4 `packages/app/src/i18n/messages/errors.ts`
- 4 `packages/app/src/transfer-review/TransferReview.tsx`
- 4 `packages/core/src/models/approval.ts`
- 4 `packages/core/src/models/user-errors.ts`
- 4 `packages/core/src/pricing/impersonation.ts`
- 4 `packages/runtime/src/handlers/approval-prepared.ts`
- 4 `packages/runtime/src/handlers/approval-preview.ts`
- 4 `packages/runtime/src/handlers/approval-types.ts`
- 4 `packages/runtime/src/handlers/reads.ts`
- 4 `packages/runtime/src/handlers/token-reads.ts`
- 5 `.dependency-cruiser.cjs`
- 5 `.github/CODEOWNERS`
- 5 `.github/workflows/ci.yml`
- 5 `.github/workflows/dependabot-automerge.yml`
- 5 `apps/extension/package.json`
- 5 `apps/mobile/ios/App/App.xcodeproj/project.pbxproj`
- 5 `apps/mobile/package.json`
- 5 `apps/mobile/scripts/verify-bundle.mjs`
- 5 `pnpm-lock.yaml`
- 5 `scripts/release-gate.mjs`
- 5 `scripts/scan/rounds.ts`
- 5 `scripts/scan/shared.ts`
- 5 `scripts/scan/start.scan.test.ts`
- 5 `security/surface-exempt.txt`
- 5 `security/surface.txt`
- 5 `vitest.setup.ts`
