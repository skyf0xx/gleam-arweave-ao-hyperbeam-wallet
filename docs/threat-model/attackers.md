# Attackers

| Attacker | Defenses | Residual risk |
| --- | --- | --- |
| Malicious websites or dApps | Users approve connections and requests. Pages reach only allowed methods. The browser supplies the origin from the top frame. | Users who approve requests they don't understand. The preview defends against this. |
| Phishing sites or fake approvals drawn in a page | Real requests open Gleam's approval UI. The security phrase shows on real unlocks and approvals. Gleam asks for the password only in its own screens. | Users who skip the phrase or don't know the rule. |
| Other browser extensions | Extensions have separate storage and pages. The keyring port accepts only Gleam's offscreen document. Calls that pose as a page still open Gleam's approval window. | • Convincing fake approval windows<br>• Extensions with the `debugger` permission, which read anything |
| Network attackers | The extension and app load only bundled code (without `server.url` or live updates). All wallet traffic uses HTTPS. Only `localhost`, `127.0.0.1` and `[::1]` can use plain `http://` to connect, read or request a signature. | Loopback `http://` stays allowed for local development. |
| Other apps on the phone | The OS sandbox keeps the database and WebViews private. Only the app reaches the worker. Gleam claims verified https links on `open.gleamwallet.app`, does not register a custom URL scheme and treats links as untrusted. Android hides overlays over the approval sheet. | Anyone can send a link. Apps with accessibility access are the malware case. |
| Malware on the user's computer or phone | The vault is encrypted. Unlocked keys stay in memory and clear on lock. | Malware that reads process memory or keystrokes wins, as does a rooted or jailbroken phone. Stolen vaults can be attacked offline (see the password policy in [By design](by-design.md)). |
| Someone at an unlocked browser | Users enter the password to export and confirm each send. | Auto-lock is 1 hour by default. Users can choose "never" after a warning. |
| Thief with the phone, or someone at an unlocked phone | The vault is encrypted at rest. Biometric unlock keeps the password behind the OS check. Leaving the app dismisses open approval sheets. Auto-lock ends the session. | Keys stay unlocked until auto-lock, even after users lock the phone or leave the app. Until then, the risk matches an unlocked browser. |
| Compromised npm dependency | The lockfile pins versions. pnpm waits 3 days before installing a new release and rejects provenance downgrades. CI reviews dependency PRs. | Code inside the extension or app can request signatures and decryptions while unlocked, and reach any https host. Non-extractable unlocked keys prevent copying keys. This is the largest open risk. |
| Hijacked GitHub account or token | Two-factor login. Protected `master` requires signed commits and passing CI on pull requests, and blocks force pushes, admins included. | Account takeovers can change the rules. |
| Compromised cloud account | The backup body is encrypted under a key wrapped by the vault password. Gleam merges only files the password can open. Restores check the clear header against the encrypted copy. | Stolen backups and stolen vaults can be attacked offline. Deleting the file deletes the backup. |
| Lying gateway, AO unit, HyperBEAM peer or price API | Gleam builds signed transactions locally from users' input. Token decimals from spawn tags count only when other gateways agree. Otherwise amounts show unscaled. Gleam checks legacy tokens' decimals again at each send review. Discovered peers serve reads only, without host permission. | Wrong balances or history on screen. Dishonest gateways can drop transactions. Anyone who published a Location record is a discovered peer. |

## Hijacked store account

**Defenses:**

- Login protection.
- Chrome Web Store: Gleam signs releases with an offline CRX key before upload.
- Play: uploads need the upload key, held in a KeePassXC database.
- App Store: login protection only.

**Residual risk:**

- Web Store takeovers can change the listing but can't publish tampered builds.
- Play takeovers can ask Google to reset the upload key.
- App Store Connect takeovers can create distribution certificates and ship builds.

## Compromised maintainer machine

**Defenses:**

- Keys stay in a KeePassXC database that unlocks only at the signing step.
- CI builds and attests the release.
- Signing scripts check the downloaded zip's hash and attestation. They do not run npm code and sign only a zip that a local rebuild of the tag reproduced.
- The app's web bundle must match the release manifest's hash before any credential unlocks.

**Residual risk:**

- A compromised machine itself.
- The CRX key sits in a private temp file during packing.
- The machine compiles and signs the app's native projects.

## Compromised CI or GitHub Action

**Defenses:**

- Actions are pinned to commit SHAs.
- Dependabot leaves Action bumps and production dependencies for review.
- Release jobs block egress and do not hold signing keys or store credentials.
- Gleam signs the CRX only for a zip a local rebuild reproduced.

**Residual risk:** Malicious Actions merged after review run with the release job's write and OIDC tokens.

## Compromised gleamwallet.app

**Defenses:**

- The site can send three messages: `gleam-points:invite` (hands over an invite code), `gleam-points:attest` (opens scan-attestation approvals that sign points ownership messages) and `gleam-points:attest-status`.
- Announcement links point only to the Gleam site and x.com.
- Production builds accept site messages only from `https://gleamwallet.app`.
- In the app, invite and attest messages arrive as `open.gleamwallet.app` links under the same schemas.

**Residual risk:**

- Misleading announcement text.
- Attestation prompts users didn't ask for.
- In the app, anyone can write an app link and send the `gleam-points:invite` and `gleam-points:attest` messages.
- Development builds of the extension also accept site messages from `http://localhost` and `http://127.0.0.1` pages.
