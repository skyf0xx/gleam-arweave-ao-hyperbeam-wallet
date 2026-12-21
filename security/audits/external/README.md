# External audits

## Kann Audits, December 2026

Kann Audits reviewed Gleam v2.1.0 at commit
`c0c2301872ed27940b8801137e31c3f5659481ea` and published two reports on
2026-12-19. They also reviewed each fix on that same commit.

| Report | Scope | File | SHA-256 |
| ------ | ----- | ---- | ------- |
| Security review (manual) | `core/signer`, `core/vault`, `runtime/handlers/prepared-check.ts`, `runtime/dispatch`, `core/ao/transfer.ts` | [Gleam-security-review-2026-12-19.pdf](Gleam-security-review-2026-12-19.pdf) | `70ce6615131c42ff37fdc669f42c60ab917beb7b7c586688695a52d85c5fa89f` |
| AI security scan | every path in `security/surface.txt` | [Gleam-AI-security-scan-2026-12-19.pdf](Gleam-AI-security-scan-2026-12-19.pdf) | `314624ef552e236305fd82200eea932f0c9e0dc3ad5fbb2012082b56eca4f76b` |

The published copies are in
[Kann-Audits/Kann-Audits](https://github.com/Kann-Audits/Kann-Audits/tree/main/reports/pdf-format).

Every change since `c0c2301` is reviewed by Gleam, not Kann: the release
audits in [`..`](..), the
[catch-up sweep](../kann-catch-up-c0c2301.md) and the
[changes since the external audit](../changes-since-external-audit.md).

### Security review

| ID | Severity | Finding | Status | Fix |
| -- | -------- | ------- | ------ | --- |
| L-01 | low | `assertTransferMatches` doesn't check an AO transfer's extra tags, data or anchor | fixed | fix(runtime): check an AO send's whole item before signing |
| L-02 | low | The Airgap signer signs Gleam Points proofs that the dApp tier refuses | accepted | [known limitation](../../../docs/threat-model/known-limitations.md) |
| I-01 | info | `checkTransaction` skips the fee check when no reward was approved | fixed | fix(runtime): refuse a dApp transaction without an approved fee |
| I-02 | info | The password blocklist can't match 154 of its 159 entries | fixed | fix(vault): refuse a common password padded to length |
| I-03 | info | AO transfer amount rules disagree; the MU post has no timeout and bypasses `fetchImpl` | fixed | fix(ao): refuse a zero or zero-padded transfer amount; fix(ao): time out the MU post and cut its error body short |
| I-04 | info | For sign and dispatch, the prepared payload's own kind picks which check applies | fixed | fix(runtime): let the approval pick a dApp payload's kind |
| I-05 | info | A cloud backup can be rolled back to an older sealed copy | accepted | [attackers: cloud account](../../../docs/threat-model/attackers.md) |
| I-06 | info | The vault password isn't Unicode-normalized before key derivation | fixed | fix(signer): derive vault keys from the NFC form of the password |
| FR-01 | medium | Vaults created from a non-NFC password no longer open | fixed | fix(signer): open vaults sealed from a non-NFC password as typed |
| FR-02 | info | The MU post still uses the global `fetch` | fixed | refactor(ao): pass fetch into finishTransfer |
| FR-03 | low | The Airgap Points attack still works through the transaction path | accepted | [known limitation](../../../docs/threat-model/known-limitations.md) |
| FR-04 | info | A vault opened through the as-typed fallback is never re-encrypted under NFC | fixed | fix(signer): reseal a vault the as-typed password opened under NFC; fix(backup): rewrap a backup key the as-typed password opened under NFC |

### AI security scan

| ID | Severity | Finding | Status | Fix |
| -- | -------- | ------- | ------ | --- |
| H-01 | high | Other extensions with the `downloads` permission can read the exported keyfile | fixed | fix(extension): save the exported keyfile from a blob: URL |
| M-01 | medium | The Airgap phone review hides every Action tag when a transaction carries two or more | fixed | fix(airgap): list every Action tag when a transaction carries several |
| M-02 | medium | Android 10 and 11: the overlay guard misses partial overlays over the approval sheet | fixed | fix(mobile): drop taps beside an overlay on Android 10 and 11 |
| M-03 | medium | A connected site without address permission can confirm the user's address through `addToken` | fixed | fix(provider): keep the address from sites without access |
| L-01 | low | Backup bodies are validated all-or-nothing, so installs on different releases drop each other's copies | fixed | fix(backup): drop only the values this release can't read |
| L-02 | low | Rejecting a request that is already being signed shows "Request rejected" while it is signed | fixed | fix(approval): disable Reject and Cancel while a request signs |
| L-03 | low | The keyfile paste box lacks the private-input attributes the phrase input uses | fixed | fix(onboarding): keep spell check and autofill off the keyfile paste box |
| L-04 | low | The mobile dApp address bar shows a pending URL the page hasn't loaded | fixed | fix(browser): show the committed page in the address bar |
| L-05 | low | The mobile address bar hides the registrable domain when tldts rejects the hostname | fixed | fix(browser): show the real domain of a host tldts calls invalid |
| L-06 | low | The Android dApp view shows page-controlled alert, confirm and prompt dialogs over the wallet UI | fixed | fix(browser): keep page dialogs off the screen on Android |
| L-07 | low | The iOS `project.pbxproj` is outside the security surface, so the release gate never sees it | fixed | fix(release): put the iOS project and app sources on the security surface |
| L-08 | low | `@capacitor/cli` auto-merges but runs in the app-signing flow | fixed | fix(mobile): check what cap sync writes beside the bundle; ci(deps): hold Capacitor CLI updates for review |
| L-09 | low | The scan CLI uses the server's release string as a path, allowing `rm -rf` outside `.gleam-scan` | fixed | fix(scan): refuse a server reply whose release isn't x.y.z |
| L-10 | low | `*.testing.ts` files are excluded from the import fences and the surface closure check | fixed | fix(deps): check test helpers against the import fences |
| L-11 | low | Unfolded lookalike scripts (Lisu, Cherokee, Coptic) bypass the token impersonation check | fixed | fix(tokens): flag only lookalike scripts and mixed-script words; fix(tokens): show lookalike tokens with a badge instead of hiding them |
| I-01 | info | `GLEAM_RELEASE_BASE_URL` bypasses the mobile bundle manifest check | fixed | fix(mobile): refuse another release download base outside tests |
| I-02 | info | `setAirgapMode` skips the password for a non-boolean `enabled` value | fixed | fix(airgap): ask for the password unless the request turns the mode on |
| FR-01 | medium | Old `data:` keyfile rows in the download history are no longer erased | fixed | fix(extension): keep sweeping the data: keyfile rows of earlier releases |
| FR-02 | low | The `verifyMessage` check is skipped when `publicKey` is null | fixed | fix(provider): ask for ACCESS_PUBLIC_KEY when verifyMessage gets a null key |
| FR-03 | low | A reject that fails is still shown as "Request rejected" | fixed | fix(approval): show the error when a reject fails |
| FR-04 | low | `@capacitor/cli` updates still merge without review | fixed | ci(deps): hold Capacitor CLI updates for review |
| FR-05 | low | Ordinary non-Latin tokens are refused and hidden as impersonations | fixed | fix(tokens): flag only lookalike scripts and mixed-script words |
| FR-06 | low | Exact copies of AO and AR are no longer refused or hidden, and lookalikes from other scripts still pass | accepted | fix(tokens): refuse and hide a token that copies a registered one again; [known limitation](../../../docs/threat-model/known-limitations.md) |

The Fix column names commits on master by subject. Find one with
`git log --grep '<subject>'`.
