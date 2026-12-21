---
commit: b1fe04b6551c7b925c5ae9f25525319cddbd7da8
previous: c0c2301872ed27940b8801137e31c3f5659481ea
date: 2026-12-22
reviewers: ["Claude (Opus), pattern sweep from Kann findings"]
---

# Kann catch-up audit: c0c2301 to fix/kann-audit

Kann Audits reviewed Gleam v2.1.0 at `c0c2301` only. This file covers what
they did not see: the 165 master commits after `c0c2301`, and the 45
commits on `fix/kann-audit` that port their fixes onto that newer code.
Kann's findings serve as a list of patterns, and each pattern was searched
for across the whole range, not only in the files Kann named.

This is not a release audit. It has no `version` and the release gate
doesn't read it.

## Scope

Diff: `c0c2301..b1fe04b6` (291 files, 118 non-test files on the surface).

Surface paths changed, grouped:

- Key material: `core/signer/envelope.ts`, `core/signer/backup-key.ts` (NFC key derivation, typed-form fallback, reseal), `core/vault/password-policy.ts` (padded common passwords), `core/backup/` (per-value reads with `readableBackupData`, pull), `runtime/handlers/wallet-lifecycle.ts` (reseal on unlock, `onlyIfSessionUnlockedAt`), `runtime/handlers/backup.ts`, `backup-merge.ts`, `backup-state.ts`, `key-session.ts`, `apps/extension/src/keyring/` (`file-urls.ts`, `server.ts`), `adapters/offscreen-keyring.ts`, `adapters/session-key-store.ts`, `adapters/downloads.ts` (keyfile saved from a `blob:` URL).
- Signing: `runtime/handlers/prepared-check.ts`, `approval-prepared.ts` (the approval picks the payload kind, the whole AO item is checked, the reward is required), `core/ao/transfer.ts` (strict amount, MU timeout, `fetchImpl`), `runtime/handlers/airgap-sign.ts`, `airgap.ts`.
- Page boundary: `runtime/dispatch/methods.ts` (`userGesture`), `runtime/handlers/provider.ts` (`verifyMessage` grant, `resolveWatchedToken`), `site-wallet.ts`, `same-site.ts` (new), `site-events.ts`, `create-runtime.ts`, `reads.ts`, `token-reads.ts`, `token-preview.ts`, `packages/provider/src/` (`permaweb-slot.ts` new, `install.ts`, `provider.ts`), `apps/mobile/plugins/dapp-view/` (committed URL, Android JS dialogs).
- Preview: `app/src/approval/` (Reject disabled while signing, failed reject shown, lookalike badge), `app/src/transfer-review/`, `app/src/screens/airgap/src/AirgapReview.tsx` (data shown, several Actions listed), `app/src/screens/browser/src/` (address bar), `app/src/hostname.ts`, `core/pricing/impersonation.ts`, `core/recipients/assess.ts`, `ui/.../ShortAddress.tsx`, `MemorableAddress.tsx`, `OverlayGuardPlugin.java`.
- Other ways in: `.github/` (Dependabot groups, automerge, action pins), `scripts/release-gate.mjs` (pbxproj version lines), `apps/mobile/scripts/verify-bundle.mjs`, `scripts/scan/`, `.dependency-cruiser.cjs`, `security/surface.txt`, `surface-exempt.txt`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, the iOS project and SPM files, `capacitor.settings.gradle`.

Not run: tests, tsc, builds. This was a read of the diff and the code it reaches.

## Checklist

| Kann pattern | Where searched | Result |
| --- | --- | --- |
| A page-supplied value or reply confirms the address without `ACCESS_ADDRESS` (AI M-03) | Every page method in `methods.ts` and `method-permissions.ts`; `provider.ts` handlers; `site-events.ts`; `connected-notice.ts` | `addToken` port holds. `tokenBalance` and `userTokens` give exact balances under `ACCESS_TOKENS` alone (K-1, from before the range). |
| A `.nullish()` param checked with `=== undefined` (AI FR-02) | All `nullish`/`optional` page params; `verifyMessage` | Port holds (`== null`). No other nullish page param guards a check. |
| A non-boolean value skips a password or check (AI I-02) | `saveAirgapMode`; new extension-tier params (`password`, `onlyIfSessionUnlockedAt`, `useGleam`); `userGesture` | Port holds. `userGesture` only decides whether a notice shows. |
| A check compares part of the signed bytes (review L-01) | `checkDataItem` and `checkTransaction` callers; `assertTransferMatches` | Port holds: target, tags, data and anchor for every data item, the own-send AO path included. |
| A check skipped when an optional field is absent (review I-01) | `prepared-check.ts`, `approval-prepared.ts`, `transfer.ts` | Port holds: `reward` is required; `anchor` is passed by every caller. |
| The builder's payload picks the check (review I-04) | `assertPreparedMatches` sign/dispatch | Port holds: no reward means a dispatch data item with an empty anchor, otherwise a transaction. |
| Amount rules disagree (review I-03) | Every `^\d+$` on an amount; `prepareTransfer`, `transferAmount` | AO amount rules now match. AR amounts keep `^\d+$`; a leading zero reads back the same in the check. |
| A network call bypasses `fetchImpl` or has no timeout (review I-03, FR-02) | `core/ao/transfer.ts`, `core/arweave/graphql.ts` | Port holds. GraphQL now times out per request. |
| A tag, Action or data hidden from a preview (AI M-01) | `AirgapReview.tsx`, `review-parts.tsx`, `other-tags` use | Port holds. Data now shows on the phone; only Gleam's own one-space AO body is hidden. |
| Untrusted text not rendered through `UntrustedText` | `AirgapReview.tsx`, `AddTokenScreen.tsx`, `ConnectionRequestScreen.tsx` | No issue. |
| Approval state shown wrong while signing or after a failed reject (AI L-02, FR-03) | Every approval screen with `onReject`; `ReviewButtons`; `ApprovalRoot` | Port holds on every signing screen. |
| Key material in a URL that other extensions read (AI H-01, FR-01) | `downloads.ts`, `file-urls.ts`, keyring `fileUrl` op, other `data:`/`blob:` use | Port holds. The sweep still erases old `data:` rows. |
| Key material reaching storage or outliving its use | Backup write `password`, reseal paths, `fileUrl` zeroize | No issue. The password stays in memory for one write. |
| Secret input without private-input attributes (AI L-03) | Every `input`/`textarea` in `app` and `ui` | Keyfile and phrase inputs hold. A revealed vault password field has none (K-3, from before the range). |
| Unicode normalization of secrets (review I-06, FR-01) | Every KDF entry, `VaultKeys`, `openEnvelope` callers, backup key wrap | Port holds: NFC first, typed form as fallback, reseal of envelopes and the backup key. |
| Password blocklist misses (review I-02) | `password-policy.ts` | Port holds. |
| Token lookalikes (AI L-11, FR-05, FR-06) | `impersonation.ts`, every `copiesRegisteredToken`/`lookalike` consumer | Port holds; FR-06's remaining scripts are a listed known limitation. |
| Mobile address bar shows a page that isn't on screen (AI L-04) | Android `committedUrl`, iOS `backForwardList`, `emitNavigation` callers | Port holds. |
| Address bar hides the registrable domain (AI L-05) | `address-parts.ts`, `AddressBar.tsx`, `hostname.ts` | Port holds. A leading `www.` label is now dropped (K-5). |
| Page-controlled native UI over the wallet (AI L-06) | `DappWebView.kt` `ChromeClient`, `DappWebView.swift` UI delegate | Port holds. |
| Overlay taps on a signing screen (AI M-02) | `OverlayGuardPlugin.java`, every `setGuarded` caller | Port holds for the approval sheet. The Airgap phone's Sign screen is never guarded (K-2). |
| Release file outside the surface (AI L-07) | Every tracked file under `apps/mobile/ios`, `apps/mobile/android`, `apps/mobile/scripts`, `scripts/`; CODEOWNERS against `surface.txt` | Port holds. `debug.xcconfig` feeds Debug builds only; `proguard-rules.pro` and `version.properties` run no code. CODEOWNERS matches. |
| Auto-merged dependency that runs in a signing flow (AI L-08, FR-04) | `dependabot.yml` groups, automerge conditions, what `release-app.sh`/Fastfile run (`pnpm install`, `vite build`, `cap sync`), `allowBuilds` | Port holds. Every direct dev dependency on that path is in `build-toolchain`. |
| A path or git argument built from server data (AI L-09) | `scripts/scan/` `release`, `commit`, `area`, `functions[].file` | Port holds. `commit` must equal `HEAD` before any `git show`. |
| Test helpers outside the fences (AI L-10) | `.dependency-cruiser.cjs` rules and excludes | Port holds. |
| An env override that bypasses a release check (AI I-01) | `verify-bundle.mjs`, `pack-release.sh`, `verify-release.sh`, `gh` calls | Port holds. `verify-release.sh` takes `GLEAM_RELEASE_BASE_URL` unguarded, but it only reports and signs nothing. |
| Airgap signs Gleam Points proofs (review L-02, FR-03) | `airgap-sign.ts` | The refusal was reverted in `ae26c657` and the risk listed in Known limitations, as Kann's FR-03 suggested. |
| Backup values validated all-or-nothing (AI L-01) | Every reader of `device.data`: merge, pull, passkeys | Port holds: each consumer guards what it reads. |
| Backup rollback (review I-05) | `attackers.md` | Listed as a limitation. |

## Findings

| id  | severity | summary | status |
| --- | -------- | ------- | ------ |
| K-1 | medium | A site granted only `ACCESS_TOKENS` reads exact balances through `userTokens({ fetchBalance: true })` and `tokenBalance` (`core/models/method-permissions.ts:33-34`). AO tokens publish their whole `Balances` table, so a nonzero balance matches one address. `getBalances` asks for `ACCESS_ADDRESS` too. Same class as Kann M-03; the code predates the range. | fixed |
| K-2 | medium | Android's overlay guard is on only while the dApp approval sheet is up (`apps/mobile/src/app-platform.ts:74-77`). The Airgap phone's review and Sign button (`AirgapSignView.tsx:171`) are never guarded, so an overlay app can paint a harmless review over a hostile QR request on any Android version. | fixed |
| K-3 | low | `PasswordField` switches to `type="text"` when revealed, with no `spellCheck`, `autoCorrect` or `autoCapitalize` attributes (`packages/ui/src/components/onboarding/PasswordField.tsx:44`). The vault password then reaches spell-check services and keyboard learning. Same class as Kann L-03; the code predates the range. | fixed |
| K-4 | info | `sameSite` treats only seven gateway domains as hosts of unrelated apps (`packages/runtime/src/same-site.ts:8-16`). On any other gateway, "Use Gleam here" for one ArNS app routes every app on that gateway to Gleam. It changes which wallet answers, not any grant. | accepted |
| K-5 | info | `hostnameOf` and the address bar drop a leading `www.` (`packages/app/src/hostname.ts:2-4`, `AddressBar.tsx:51`). On a gateway, `www.<gateway>` is an ArNS app, and its connect prompt then names the gateway itself. | accepted |

## Notes

- K-1: the matrix gives `disclosure` with `one-click` Medium. The user agreed to share balances, not the address. Fixed in "fix(provider): keep token balances from sites without the address": `tokenBalance` and `userTokens` with balances need `ACCESS_ADDRESS`, as `getBalances` does.
- K-2: `mismatch` with `unusual` (Airgap mode, plus an overlay app on the phone) is Medium, as Kann rated M-02. Fixed in "fix(airgap): drop overlay taps on the phone's Sign screen": the review holds the guard while it is on screen.
- K-3: the matrix reads `key` with `unusual` as Medium. It is rated Low to match Kann's L-03, which covered the keyfile itself. Fixed in "fix(onboarding): keep spell check off a revealed vault password". It takes the spell-check and keyboard attributes, not all of `PRIVATE_INPUT`: password managers may still save the vault password.
- K-4 and K-5 are info and recorded here only. Neither changes a grant or what is signed.
- Every port was checked against the code paths that changed after `c0c2301`. None lost its fix. The Airgap Points refusal (review L-02) was dropped on purpose and is listed as a limitation.
- Seen but not reported: `OffscreenKeyring.fileUrl` can mark a document "files only" while an unlock is creating it, and closing it then drops the keys. That needs a keyfile save and an unlock at the same instant, and costs one unlock.
- Known limitations: no change from this audit. The range added the FR-06 lookalike entry and the Airgap Points entry, and `by-design.md` now names other extensions reading the exported key as a finding.
