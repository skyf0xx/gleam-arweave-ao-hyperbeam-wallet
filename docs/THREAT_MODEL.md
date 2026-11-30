# Gleam threat model

Gleam is a wallet for Arweave and AO. It ships as a Chrome extension and
as an iOS and Android app. Both run the same core and runtime.
Deliberate trade-offs are under [By design](#by-design) and gaps under
[Known limitations](#known-limitations).

To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## What Gleam protects

1. **Keyfiles:** Arweave RSA-4096 keyfiles (JWKs) hold the signing
   authority over users' AR, AO tokens and collectibles.
2. **User approval:** Gleam signs, decrypts or sends only requests users
   approve.
3. **Privacy:** The sites users connect to and the addresses linked to
   them.

## Architecture and trust boundaries

The extension and app use four layers. The runtime holds unlocked keys
and signs.

```text
 dApp page (untrusted)      provider script; window.arweaveWallet
        │ top frame supplies the origin
 relay                      passes page calls on
        │
 runtime (trusted)          dispatcher, handlers, approvals, keys
        │
 wallet UI (trusted)        Gleam's screens and approval UI
```

| Layer | Extension | App (iOS, Android) |
| --- | --- | --- |
| dApp page | A browser tab | A native dApp WebView with its own profile and data store |
| Relay | Content script in the isolated world, top frame only | The dApp WebView's native message handler, passed on by the wallet WebView |
| Runtime | Background service worker | A separate worker started by the wallet WebView |
| Unlocked keys | Keyring offscreen document | The runtime worker's heap |
| Wallet UI | Popup, side panel, approval window, passkey window | The wallet WebView, which draws the approval sheet |

- **Callers:** In the extension, the background reads each message's sender from
  Chrome (`sender`).
  - Content scripts can send `providerCall` and two read-only questions
    about their own tab.
  - Key export, wallet creation and approvals are available to extension
    pages (`isExtensionPageSender` in `apps/extension/src/sender.ts`).
  - In the app, the worker connects to the wallet WebView, which
    loads the bundled app. Its calls use the extension pages' permission
    level. dApp calls arrive through `pageCall` at the content script's
    level (`apps/mobile/src/worker/host.ts`).
- **Origins:** The top frame supplies the page's origin.
  - In the extension, iframes don't get the content script.
  - In the app, native code reads message origins and frames from
    the WebView (`WKFrameInfo` on iOS, the web message listener on
    Android). `attestedOrigin` (`apps/mobile/src/adapters/dapp-bridge.ts`)
    drops subframe messages and origins that aren't valid http(s)
    origins.
  - The extension and app reject sandboxed documents with opaque origins.
- **Page methods:** Pages can call the methods in
  `PROVIDER_SURFACE_METHODS` (`packages/messaging/src/page-protocol.ts`),
  which are separate from the key and approval methods. The dispatcher
  checks the list before handlers run.
- **App worker:** `exposeMethods` (`apps/mobile/src/adapters/comlink-guard.ts`)
  lets callers use only `dispatch`, `pageCall`, `tabClosed`, `resume`
  and `openLink` through Comlink, one method per call, with cloneable
  arguments.
- **Connections:** Sites need an approved connection to read anything.
  Users approve `connect` and revoke connections in Settings → Connected
  apps.

## How Gleam stores keys

**At rest:** Gleam encrypts keyfiles with AES-256-GCM under a key that
Argon2id derives from users' passwords (64 MiB, 5 passes, parallelism 1,
16-byte random salt, 12-byte random IV). See
`packages/core/src/signer/envelope.ts`.

- Additional authenticated data (`gleam:v2:<walletId>:<address>`) binds
  ciphertexts to their wallet records. Envelopes moved onto other
  wallets' records fail to decrypt.
- The derived key is a non-extractable WebCrypto key. Gleam zeroes
  password bytes and raw Argon2id output after use.
- PBKDF2-HMAC-SHA256 (v1, 600,000 iterations) envelopes still open.
  Unlocking re-encrypts them with Argon2id.
- The runtime bounds stored Argon2id parameters.

The extension stores vaults in `chrome.storage.local`. The app stores
them in a SQLite database that only the runtime worker writes
(`apps/mobile/src/adapters/storage.ts`). The database isn't encrypted
again. Platform backups skip it:

- **iOS:** the database sits in `Library/CapacitorDatabase`, excluded
  from iCloud and device backups
  (`capacitor.config.ts`).
- **Android:** `allowBackup="false"` and `data_extraction_rules.xml`
  exclude all domains from cloud backup and device transfer.

**While unlocked:** Unlocking decrypts keyfiles and imports them as
non-extractable WebCrypto keys: one RSA-PSS signing key per hash
(SHA-256, SHA-384, SHA-512) and one RSA-OAEP decryption key. They exist only in
memory. Gleam writes nothing key-related to disk.

Gleam drops its reference to the decrypted JWK after import. JavaScript
may keep parsed copies in memory until garbage collection, and strings
can't be overwritten.

- **Extension:**
  - The background sends the JWK once to the keyring, an offscreen
    document it opens for this purpose
    (`apps/extension/entrypoints/keyring/`).
  - The keyring opens a port to the background and reconnects when
    the service worker restarts.
  - The background checks Chrome's sender (extension id, page URL, no
    tab, offscreen document id) and accepts the port only from the
    keyring document. It disconnects other pages that connect under the
    keyring's name.
  - What the background posts on the port reaches only the keyring.
  - What the keyring posts back (signatures and decrypted plaintexts)
    reaches all extension pages listening for connections. Such pages can also send the keyring requests. No Gleam page listens.
    A compromised one is the "compromised dependency" case below.
  - `chrome.storage.session` holds only addresses, public keys and which
    wallets are unlocked. It lives in memory, clears when the browser
    closes, and content scripts and web pages can't read it.
  - Wallets count as unlocked only while the session lists them and the
    keyring holds their keys. If the keyring document is gone, wallets
    read as locked.
- **App:**
  - Keys and session records live in the runtime worker's heap
    (`apps/mobile/src/adapters/session-key-store.ts`,
    `apps/mobile/src/adapters/storage.ts`).
  - The main thread can ask the worker to sign or decrypt through
    `dispatch`. It has no path to keys.
  - The OS ending the app's process locks all wallets.

**Locking:** See `packages/runtime/src/handlers/key-session.ts`.

- Lock, auto-lock, wallet removal and reset clear the keys, as does
  browser startup in the extension.
- Locking overwrites session entries before removing them.
- Locks and unlocks run one at a time.
- Auto-lock runs on key reads and every minute.
- Timeouts reset when users open Gleam's screens or approve or reject
  requests. Activity from connected sites doesn't reset them.
- In the extension, vaults also lock when the computer's screen locks.
- The OS suspends the app's JavaScript in the background. On resume, the
  timer runs the checks it missed once
  (`apps/mobile/src/adapters/timer.ts`).

**Passkey unlock (extension):** A passkey's WebAuthn PRF output wraps the
vault password. Unlocking recovers the password, then unlocks as typing
it would. The relying party is the extension id.

**Biometric unlock (app):** Users can unlock their vault with strong
(Class 3) biometrics.

- iOS protects the stored password with Keychain access control.
- Android uses a Keystore key tied to `BiometricPrompt` and a
  `CryptoObject`.
- Changing the enrolled biometrics invalidates the stored password.
- Biometric unlock uses the same password-based flow as typing the
  password (`apps/mobile/src/adapters/biometric-unlock.ts`).

**Hardware wallets:** Keystone (extension and app) and Ledger (extension)
keep keys on the device. Gleam stores only public keys and addresses.

**Watch wallets:** Addresses without keys. Sites can't
connect while one is active, and Gleam rejects signing calls for it before approvals open.

**Vault backup:** Backups are off until users turn them on. They keep one file in users' cloud accounts:

- **Extension and Android:** a Google Drive app folder (`drive.appdata`
  scope).
- **iOS:** a record in the app's CloudKit private database.

The file:

- A random backup key encrypts the body.
- Gleam wraps the backup key under the vault password in the same
  Argon2id envelope the wallets use
  (`packages/core/src/signer/backup-key.ts`). It holds the unwrapped key
  only beside the signing keys while Gleam is unlocked.
- The body holds wallets with their sealed keyfiles, contacts, added
  tokens, saved sites and settings, and the storage keys
  `packages/core/src/backup/file.ts` lists.
- The clear header holds the wrapped backup key and, for enrolled
  passkeys, the vault password wrapped under the passkey's PRF output.

## Signing and approvals

- **Signing, decryption and transfer requests from a site open
  Gleam's approval UI** with a preview decoded from the request.
  - In the extension, it's a separate Gleam window.
  - In the app, it's the approval sheet, drawn by the wallet WebView
    with the dApp view hidden. Requests that arrive meanwhile wait
    their turn (`apps/mobile/src/adapters/approval-sheet.ts`).
- **Approvals return a request id and approve or reject.** The runtime signs its stored copy of the request. The preview and the signed bytes come from the same object.
- **A security phrase marks Gleam's screens.** Users who pick one
  see it, with an icon drawn from it, on the unlock screen and on
  approvals. Pages can't read Gleam's storage, so fake approvals drawn
  in a page can't show it
  (`packages/core/src/models/security-phrase.ts`).
- **Other apps can't tap Approve through an overlay.** While the
  approval sheet is up on Android, Gleam hides other apps' overlays
  and drops taps that start under other apps' windows. The sheet
  then shows an overlay warning
  (`apps/mobile/android/app/src/main/java/app/gleamwallet/OverlayGuardPlugin.java`).
- **Gleam rejects Gleam Points payloads from sites**, before approvals
  open (`packages/runtime/src/dispatch/methods.ts`): `signMessage` calls
  whose data starts with `gleam-points:`, and `sign` or `dispatch` calls
  with a `Gleam-Points` tag. Hardware proofs are built so site
  transactions can't match them (`core/points/ownership.ts`).
- **There is no auto-approval setting.**
- **Requests expire.** Gleam rejects unanswered requests after 5 minutes
  (20 for scan attestations from the Gleam site). Hardware wallets'
  requests can wait on the device up to 15 minutes (30 for scan
  attestations) while the approval reports device activity.
- **AO messages are built and signed with plain WebCrypto**
  (`packages/core/src/ao/transfer.ts`).

## Attackers

| Attacker | What they try | What stops them | What's left |
| --- | --- | --- | --- |
| Malicious website or dApp | <ul><li>Read addresses</li><li>Sign or send without consent</li><li>Reach key methods</li></ul> | <ul><li>Connecting needs users' approval</li><li>Requests need approval</li><li>Pages can call an allowed list of methods</li><li>Browsers provide pages' origins from the top frame</li></ul> | Users approving requests they don't understand. The preview is the defense. |
| Phishing site or fake approval drawn in a page | Trick users into typing the password or approving | <ul><li>Real requests open Gleam's window in the extension, and the approval sheet with the dApp view hidden in the app</li><li>The security phrase, once picked, shows on real unlocks and approvals</li><li>Gleam doesn't ask for the password inside a page</li></ul> | Users who haven't picked a phrase or don't know the rule. |
| Another browser extension | <ul><li>Call `window.arweaveWallet` as pages</li><li>Open windows styled like Gleam's approval</li><li>Read Gleam's storage</li><li>Reach the keyring</li></ul> | <ul><li>`chrome.storage` and extension pages are per-extension</li><li>The keyring port accepts connections from Gleam's offscreen document (`isKeyringSender` in `apps/extension/src/adapters/offscreen-keyring.ts`)</li><li>Calls made as the page still open Gleam's approval window</li></ul> | <ul><li>Convincing fake approval windows (the phishing case above)</li><li>Extensions with the `debugger` permission can read anything (the malware case below)</li></ul> |
| Another app on the phone | <ul><li>Read Gleam's storage</li><li>Reach the runtime</li><li>Open Gleam with crafted links</li><li>Draw over the approval sheet</li></ul> | <ul><li>The OS sandbox keeps Gleam's database and WebViews private</li><li>The worker can't be reached from outside the app</li><li>Gleam claims only verified https links on `open.gleamwallet.app`</li><li>Gleam registers no custom URL scheme</li><li>Gleam parses all links as untrusted (`apps/mobile/src/worker/points-link.ts`, `apps/mobile/src/adapters/browse-link.ts`)</li><li>On Android, the approval sheet hides other apps' overlays and drops taps that start under other apps' windows (`OverlayGuardPlugin.java`)</li></ul> | <ul><li>Anyone can send a link (see the gleamwallet.app row)</li><li>Apps with accessibility access are the malware case below</li></ul> |
| Network attacker | <ul><li>Inject requests into pages</li><li>Tamper with data</li></ul> | <ul><li>The extension's code ships in the CRX</li><li>The app's code ships in its bundled `dist/`</li><li>The app has no `server.url` and no live-update plugin</li><li>HTTPS for all wallet traffic</li><li>Plain-`http://` sites can't connect, read or request a signature, except `localhost`, `127.0.0.1` and `[::1]`</li></ul> | Loopback `http://` stays allowed for local development. |
| Compromised npm dependency | Read the unlocked key and send it out | <ul><li>The lockfile pins dependency versions</li><li>pnpm waits 3 days before installing a new release</li><li>pnpm refuses provenance downgrades</li><li>CI reviews dependency PRs</li></ul> | <ul><li>Code inside the extension or the app can ask for signatures and decryptions while the wallet is unlocked</li><li>It can reach any https host or load an image from any https URL</li><li>It can't copy the key, because unlocked keys are non-extractable</li><li>The largest open risk</li></ul> |
| Hijacked store account | Push a malicious update to all users | <ul><li>The accounts' login protection</li><li>Chrome Web Store: Gleam packs and signs releases with an offline CRX key before upload</li><li>Play: Google requires uploads signed with the upload key, which lives in a KeePassXC database</li><li>App Store: no further protection</li></ul> | <ul><li>Web Store takeovers can't publish tampered builds, because uploads must match the signed CRX. They can still publish unrelated or reverted listing changes</li><li>Play takeovers can ask Google to reset the upload key</li><li>App Store Connect takeovers can create distribution certificates and ship builds</li></ul> |
| Hijacked GitHub account or token | Change the source or CI | <ul><li>Two-factor login</li><li>Protected `master`: signed commits, PR with passing CI, no force-push, no admin bypass</li></ul> | Account takeovers can change the rules. |
| Malware on the user's computer or phone | <ul><li>Copy the vault</li><li>Log keystrokes</li></ul> | <ul><li>Gleam encrypts the vault</li><li>Unlocked keys stay in memory and clear on lock</li></ul> | <ul><li>Malware that can read process memory or keystrokes wins, as does a rooted or jailbroken phone</li><li>Stolen vaults can be attacked offline (see the password policy under By design)</li></ul> |
| Someone at an unlocked browser | <ul><li>Send funds</li><li>Export the key</li></ul> | <ul><li>Export needs the password</li><li>Sends need confirmation</li></ul> | Auto-lock is 1 hour by default. Users can choose "never", with a warning. |
| Thief with the phone, or someone at an unlocked phone | <ul><li>Send funds</li><li>Export the key</li></ul> | <ul><li>Gleam encrypts the vault at rest</li><li>Biometric unlock keeps the password behind the OS's biometric check</li><li>Leaving the app dismisses open approval sheets (`apps/mobile/src/adapters/app-away.ts`)</li><li>Auto-lock locks after the chosen time without use</li></ul> | <ul><li>Locking the phone or leaving the app doesn't lock Gleam (see Known limitations)</li><li>Within the auto-lock time, the risk matches an unlocked browser</li></ul> |
| Compromised cloud account | Read or replace the vault backup | <ul><li>Gleam encrypts the backup's body under a key wrapped under the vault password</li><li>Files the password can't open aren't joined or merged into this install</li><li>Each restore checks the clear header against the encrypted copy</li></ul> | <ul><li>Stolen backups can be attacked offline, as stolen vaults can</li><li>Deleting the file loses the backup</li></ul> |
| Compromised gleamwallet.app | <ul><li>Message the extension</li><li>Show users signing requests</li><li>Show announcements</li></ul> | <ul><li>The site can send the `SITE_MESSAGES` in `packages/runtime/src/dispatch/methods.ts`</li><li>`gleam-points:invite` hands over an invite code</li><li>`gleam-points:attest` opens scan-attestation approvals, which sign points ownership messages</li><li>`gleam-points:attest-status` checks whether the wallet can sign attestations</li><li>Announcement links can point only to the Gleam site and x.com</li><li>Production builds accept site messages from `https://gleamwallet.app` (`isSiteOrigin` in `packages/runtime/src/dispatch/site.ts`)</li><li>In the app, the invite and attest messages arrive as links on `open.gleamwallet.app`, held to the same handlers and schemas</li></ul> | <ul><li>Misleading announcement text</li><li>Attestation prompts users didn't ask for</li><li>Anyone can write an app link, so in the app any sender can send those two messages</li><li>Development builds of the extension also accept site messages from any `http://localhost` or `http://127.0.0.1` page, so local pages can send them invites and scan attestations</li></ul> |
| Compromised maintainer machine | <ul><li>Steal the CRX signing key or the store and keystore credentials</li><li>Ship a tampered build</li></ul> | <ul><li>The keys stay in a KeePassXC database that unlocks only at the signing step</li><li>CI builds and attests the release zip</li><li>`pack-release.sh` checks the downloaded zip's hash and `gh attestation verify` before signing</li><li>`pack-release.sh` runs no npm code</li><li>The local rebuild (`verify-release.sh`) runs in a separate terminal session and leaves a receipt of the hash it reproduced</li><li>`pack-release.sh` signs only a zip that matches that receipt</li><li>`release-app.sh` builds the app's web bundle from a signed tag on `master`</li><li>`release-app.sh` signs only a bundle whose hash matches the release manifest's `mobileBundleSha256`, before any credential is unlocked</li></ul> | <ul><li>A compromised machine itself</li><li>`pack-release.sh` writes the CRX key to a private temp file for the `chrome --pack-extension` call</li><li>The machine compiles and signs the app's native projects</li></ul> |
| Compromised CI or GitHub Action | <ul><li>Swap the release zip or manifest</li><li>Mint a provenance attestation for another file</li><li>Exfiltrate a token</li></ul> | <ul><li>Gleam pins Actions to commit SHAs</li><li>Dependabot doesn't auto-merge Action bumps or production dependencies</li><li>Release jobs block egress (harden-runner)</li><li>Release jobs hold no signing keys or store credentials</li><li>Gleam signs the CRX only for a zip a local rebuild of the tag reproduced</li></ul> | Malicious Actions merged after review run with the release job's write and OIDC tokens. |
| Lying gateway, AO unit, HyperBEAM peer or price API | Show wrong balances, history or prices | <ul><li>Gleam builds signed transactions locally from users' input</li><li>Gleam keeps tokens' spawn-tag decimals only when all other gateways that answer give the same ones. Otherwise they stay unknown and amounts show unscaled (`queryCheckedTokenMetadata`)</li><li>Legacy tokens without decimals in their spawn tags use the value from their `Info` response. The wallet checks it again whenever the user reviews or approves a send (`loadTokenMetadataWithFreshDecimals`)</li><li>Peers discovered from on-chain Location records serve only reads and get no host permission</li></ul> | <ul><li>Wrong balances or history on screen</li><li>Dishonest gateways can drop transactions</li><li>Discovered peers are anyone who published a Location record</li></ul> |

## Network connections and data sharing

Gleam uses these external services:

- **Arweave gateways:** `arweave.net` is the default. Gleam also uses
  fallback gateways and gateways users set. Gateways provide balances and
  history (GraphQL) and accept posted transactions.
- **Arweave bundler:** `up.arweave.net` receives transactions that sites
  send through `dispatch`.
- **AO services and peers:**
  - `mu.ao-testnet.xyz` receives AO messages.
  - `cu.ao-testnet.xyz` returns results.
  - `state.forward.computer` provides AO state.
  - HyperBEAM peers, `alpha.neo.zephyrdev.xyz` and
    `charlie.neo2.zephyrdev.xyz` provide token balances and accept signed
    transactions that gateways can't take.
  - Balance and collectible reads fall back to other enabled peers: a
    shipped community list and nodes discovered daily from on-chain
    location records (`core/ao/peer-discovery.ts`).
- **Gleam services:**
  - `api.gleamwallet.app` receives token ids for prices and relays them
    to CoinGecko and CoinPaprika.
  - `api.gleamwallet.app` receives the wallet address, a signed proof of
    ownership and a device id for Gleam Points.
  - `gleamwallet.app` serves announcements, the newest release per
    platform, and the extension's welcome and uninstall pages.
- **Vault backups (optional):** Google Drive (`www.googleapis.com`) on
  the extension and Android, CloudKit on iOS. Both store the encrypted
  file in the user's account.

Pages in the app's dApp view make connections, as in a browser tab.

The extension's content security policy (`apps/extension/src/csp.ts`)
and the app's (`apps/mobile/index.html`) require `https:` for `fetch` and
other connections, and allow any https host (see
[By design](#by-design)).

Keys, passwords and seeds leave the device only in encrypted form.
Gateways see the addresses they are asked about.

## By design

Gleam follows **informed security** for choices it leaves to users. It
defaults to the stronger guarantee, and users can turn it off after being
told the risk.

Flag such a setting if:

- users aren't told the risk,
- users can't see the current setting, or
- the setting changes without them.

Auto-lock is one of these settings. The other entries are trade-offs
with reasons. Only what an entry names is by design, and weaker
options are open to report. Entries state the decision and the reason,
then list what to flag under *Still a finding if*.

- **Auto-lock can be set to "never".** Some users keep Gleam open all
  day.
  - New installs default to 1 hour.
  - In the extension, the vault also locks when the computer's screen
    locks. "Never" turns off both.
  - Settings → Security shows the current behavior. The extension shows
    "Gleam stays unlocked always even when your computer locks." The app
    shows "Gleam stays unlocked always." The Settings list also shows
    the current timeout.
  - Only Gleam's screens can change the setting. `setLockSettings`
    is extension-tier in `packages/runtime/src/dispatch/methods.ts`.
  - Vaults without a stored timeout read as 1 hour. Updates don't write a
    timeout.
  - Vaults holding only hardware wallets have no password and never
    lock.
  - *Still a finding if,* by any path:
    - web pages, dApp view pages, content scripts, links or messages
      from outside Gleam's screens change the timeout,
    - the setting changes on update,
    - vaults holding password-encrypted keys stay usable past the chosen timeout, or
    - in the extension, such vaults stay usable past a screen lock
      with any timeout other than "never".
- **The password policy is a minimum length and a blocklist.**
  - Vault passwords need at least 12 characters and can't be one of
    about 160 common passwords, matched case-insensitively
    (`packages/core/src/vault/password-policy.ts`).
  - Character-class rules push users toward predictable patterns, so
    Gleam has none.
  - Argon2id slows each guess against a stolen vault or backup.
    Reused or predictable passwords can still be guessed.
  - The runtime checks the policy when the first wallet sets the vault
    password. Later wallets must open the existing vault with the same
    password.
  - *Still a finding if,* by any path (the UI, a direct call to the
    runtime, an import, a restore):
    - vaults end up protected by passwords shorter than 12 characters or on the blocklist, or
    - new envelopes use weaker parameters than the Argon2id ones
      under "How Gleam stores keys".
- **Key export saves an unencrypted keyfile once the password is
  given.** Other Arweave wallets import a standard keyfile.
  - Export asks for the vault password even while unlocked. The screen
    shows a warning that the file isn't password-protected.
  - In the extension, the background decrypts the keyfile and saves it
    through `chrome.downloads`, so the plaintext stays out of messaging
    to the popup. Chrome keeps a download's `data:` URL in its history,
    so the background erases that row once the download settles
    (`apps/extension/src/adapters/downloads.ts`).
  - In the app, the runtime worker passes the file to the wallet
    WebView. The WebView writes it to a folder in the app's cache
    (excluded from backups, and the only folder Android's
    `FileProvider` shares), opens the share sheet, and deletes the
    folder once the sheet closes. The next start sweeps leftovers from a
    killed app (`apps/mobile/src/adapters/file-saver.ts`).
  - The app users pick in the share sheet receives the plaintext
    keyfile.
  - *Still a finding if,* by any path:
    - Gleam saves or returns the plaintext keyfile without the correct
      password,
    - it reaches the popup, content scripts, pages or the dApp view,
    - pages can make Gleam save it,
    - the extension's download history rows still hold the key after
      downloads complete or are cancelled, or
    - the app's copy outlives the share sheet past the next start.
- **Gleam allows plain `http://` on loopback.** Developers run dApps on
  `http://localhost`, and loopback traffic stays on the device.
  - Gleam rejects all page methods from plain-http origins, reads and
    `connect` included, except `disconnect` and calls from a hostname
    that is exactly `localhost`, `127.0.0.1` or `[::1]`
    (`isSecureSigningOrigin` in
    `packages/core/src/policy/signing-origin.ts`, checked on calls in `packages/runtime/src/create-runtime.ts`). Grants made before a
    site lost https read nothing.
  - The app's dApp view can show plain-http pages, marked insecure in
    the address bar. The same rule rejects their calls.
  - *Still a finding if,* by any method, plain-http origins with other
    hostnames connect, read addresses or balances, or open approvals.
    Examples are `foo.localhost`, LAN addresses and public hosts.
- **Gleam rejects `privateHash`.** Wander's `privateHash` digests the
  private key itself.
  - Gleam's unlocked keys are non-extractable, so it can't compute one.
  - A value derived from the key is a risk without a matching need.
    `encrypt`, `decrypt` and `signMessage` cover its uses.
  - All sites get the same error before grant checks, and no
    approval opens (`REFUSED_PROVIDER_METHODS` in
    `packages/core/src/models/method-privileges.ts`).
  - *Still a finding if,* by any path:
    - `privateHash` resolves, or
    - provider methods return values derived from private key material,
      other than signatures or decryptions users approved.
- **A site's connection follows the active wallet.** As in Wander, grants
  apply to whichever wallet is active.
  - After users switch to or import another wallet, sites with "See your
    address" read the new active address. They can ask it for
    signatures in approvals that name the signing wallet.
  - `grant.walletId` records which wallet approved the connection
    (`GrantedCall` in `packages/runtime/src/handlers/provider.ts`).
  - Users who keep wallets apart disconnect sites before switching.
  - *Still a finding if,* by any path:
    - sites without "See your address" learn any address other than
      from signatures users approved (see the next entry),
    - sites with only "See your address" learn the addresses of wallets
      that weren't active while they were connected, or the list of
      wallets that "See all your wallets" covers, or
    - approvals name different wallets from the ones that sign.
- **Signed transactions and data items include the signer's public
  key.** Its hash forms the wallet address.
  - `sign`, `signDataItem` and `batchSignDataItem` return the signing
    wallet's address to sites once users approve, even without "See your
    address". Arweave wallets do the same.
  - Approvals name the wallet that signs.
  - *Still a finding if*:
    - sites learn addresses without signatures users approved, or
    - signed results carry different wallets' keys from the ones
      approvals named.
- **Connected sites can ask whether a token is in the wallet's list.**
  - `addToken` and `isTokenAdded` need a connection and no other
    permission, as in Wander.
  - `isTokenAdded` checks one process id at a time against the local
    watched list. The list also holds tokens the wallet discovered
    itself. Token balances are public on-chain.
  - *Still a finding if*:
    - sites without grants get answers, or
    - any call returns the list, balances or anything beyond that one
      bit.
- **Gleam rejects the deprecated `signature`.** Wander's `signature`
  signs RSA-PSS straight over the bytes sites pass, with a salt length
  they pick.
  - Sites that pass a hash they computed get signatures equal to `signMessage` over messages, or to transaction or data item signatures. No preview can decode it, including a Gleam Points proof
    that `signMessage` rejects.
  - Gleam rejects it the same way as `privateHash`.
  - *Still a finding if,* by any path, pages get RSA-PSS signatures over
    bytes they chose without Gleam hashing or encoding them itself.
- **The content security policy allows any https host.** `connect-src`
  is `https:`, a scheme-wide setting, because users add gateways and HyperBEAM peers at
  runtime. Images load from any https URL for token logos and NFT
  thumbnails.
  - Code running inside Gleam can therefore reach any https host, and
    image URLs can carry data out.
  - The extension (`apps/extension/src/csp.ts`) sets `script-src 'self'
    'wasm-unsafe-eval'`, `object-src 'none'`, `base-uri 'none'` and
    `connect-src https:`. `default-src` is unset, so image, font and
    frame sources are unrestricted.
  - The app (`apps/mobile/index.html`) sets `default-src 'self'`, the
    same `script-src`, `object-src`, `base-uri` and `connect-src`,
    `img-src 'self' https: data: blob:`, `frame-src 'none'` and
    `form-action 'none'`.
  - *Still a finding if,* by any path:
    - code from remote sources runs in extension pages, the service worker, the wallet WebView or the runtime worker, or
    - Gleam sends or receives wallet data over a non-https connection.
- **Dependency advisories that touch only development tools.** The
  packages below have no patched release, or have one only in a major
  version that the dependent pulling them in doesn't accept.
  - `osv-scanner.toml` ignores these advisories until 2027-04-16, or the date noted below. The scan then fails again and the entry is re-checked.
  - All Gleam signatures are RSA-PSS through WebCrypto
    (`core/signer/keys.ts`, `core/arweave/rsa-pss.ts`).
  - `elliptic` ≤ 6.6.1 (GHSA-848j-6mx2-7j84): faulty ECDSA nonces can
    leak the signing key.
    - It enters the lockfile through `@dha-team/arbundles`
      (`@ethersproject/signing-key`, `secp256k1`), a devDependency of
      `packages/core`. Its tests use it to cross-check our ANS-104
      encoding.
    - It also enters through `vite-plugin-node-polyfills`'
      `crypto-browserify`, which the build doesn't include (it polyfills only `stream` and `events`).
    - A production build contains no elliptic code. Its curve constants,
      error strings and `HmacDRBG` are absent from `.output/chrome-mv3`.
  - `minimatch` (GHSA-g3hv-75wg-m249): fixed only in 11.0.1, a major
    that `eslint` and `typescript-estree` don't accept.
    - It reaches only lint and `web-ext` tooling, which match the repository's globs. It isn't in the build.
    - Its ignore runs until 2027-01-31.
  - `glob` (GHSA-3g3m-2fjr-6pw4): fixed only in 14.0.2, a major that
    `rimraf` doesn't accept.
    - It reaches only `@capacitor/cli` at build time, which passes
      `rimraf` no `AbortSignal`. It isn't in the build.
    - Its ignore runs until 2027-01-31.
  - *Still a finding if,* by any path:
    - `.output/chrome-mv3` or `apps/mobile/dist` contains code from any
      of these packages,
    - shipped code signs or verifies with ECDSA or PKCS#1 v1.5, so the
      advisory's harm reaches users, or
    - a patched version that the dependent accepts exists for any of
      them, which ends the ignore.

## Known limitations

- **Hardware wallets sign only part of the API.** See
  `core/models/capabilities.ts`.
  - **Ledger:** AR transactions, plus data items (AO sends,
    `signDataItem`) on the beta Permaweb app. `dispatch` stays on L1.
    No messages.
  - **Keystone:** transactions, data items and messages.
  - Neither decrypts or exports.
  - The mobile app supports Keystone only.
- **Leaving the app or locking the phone doesn't lock Gleam.** Only
  auto-lock does.
    - Auto-lock runs after the chosen time without use.
  - The OS suspends the app's JavaScript in the background. Unlocked
    keys stay in the worker's memory past the timeout until the app
    resumes or the OS ends the process.
  - On resume, the missed check locks before anything reads a key.
- **On Android, dApp pages and the wallet share a renderer process.**
  - Renderer exploits in pages loaded in the dApp view can reach the
    memory of the wallet WebView.
  - Isolating them needs a separate process for the dApp view. Gleam accepts
    this for now.
  - The separate profile still keeps cookies and storage apart. The dApp
    view doesn't open on a WebView without `MULTI_PROFILE`.
- **iOS allows screenshots of the import screens.** The privacy screen
  is on only while users import keyfiles or recovery phrases
  (`apps/mobile/src/adapters/secure-screen.ts`).
  - **Android:** sets `FLAG_SECURE` (no screenshots, a blank recents
    card).
  - **iOS:** covers only the app switcher. Blocking screenshots needs an
    unofficial window-layer change.
- **Pending figures depend on the nodes Gleam ships with.**
  - Token nodes' 2xx responses count as accepted without gateway
    confirmation.
  - The first node to respond sets `swap-height`, so lying nodes can
    clear pending deductions early.
  - `+N arriving` notes show the amount senders chose until tokens apply
    or drop it.
  - Pending AR sends leave out the fee and can count twice between
    mining and the next activity read.
  - None of these change what is signed, and the network or the token
    rejects sends above the real balance. The worst case is a send that
    reads pending, then failed after 2 hours, with nothing moved.
- **Gleam doesn't vet failover peers.** When the active HyperBEAM peer is
  down, token balance and collectible reads try up to two more enabled
  peers. These include community nodes and ones announced in on-chain
  location records, which anyone can publish.
  - Such nodes see the wallet address and can return wrong balances or
    list collectibles the wallet doesn't hold.
  - Discovered URLs must be bare public https origins that respond as a
    node.
  - Their answers don't affect what is signed. A wrong balance can
    misstate the balance and balance-after lines or block a send as over
    the balance.
  - Users can remove peers in Network & peers.
- **Prices are display only.** Lying nodes can post collectible listings
  above 0.1 AR, and wrong FX rates from the Points API
  misstate fiat figures. Neither feeds signatures or sends, which are
  typed and checked in token units.
- **A dApp's L1 token transfer can lose its quote.** If the token host
  hangs past 10 seconds, Gleam rejects the transfer after approval. No
  funds are at risk.
- **Translated errors match whole messages.** `matchUserError` shows the
  translated sentence for messages equal to a template. AO process
  errors skip `errorText`. Placeholders can't change the sentence around
  them.
- **Translations are machine-written.** Approval and recovery text in
  Chinese, Korean, Japanese, Spanish, Portuguese, Turkish, Vietnamese,
  Russian and Indonesian is spot-checked but not reviewed by native
  speakers. Decoded transaction data, addresses and tag values are never
  translated.
- **The stored query cache is plaintext.** Anyone with access to the
  browser profile or the app's storage can read balances and activity
  without unlocking. The cache holds no key material.
- **An APK install can't update to the Play Store build.** The APK is
  signed with the upload key, and Play installs use the Play signing
  key. Moving over means uninstalling, which deletes vaults that aren't
  backed up.
- **App link and dApp-view gaps:**
  - `target=_blank` or `window.open` calls from cross-origin iframes use
    the main-frame path for external-app links, so the "Open in another
    app?" prompt can carry page-chosen text. Users still have to tap
    Open, and the prompt names the site.
  - Attest links opened while the app is locked wait, then show as
    approval sheets after the next unlock.
  - The approval sheet doesn't wait for the native dApp view to hide.
    The view sits above the sheet, so it receives taps meant for the
    sheet.
  - Invite links redeem their codes without a tap. They sign nothing; the
    extension's site message works the same way.
- **The Swift CodeQL job runs without `harden-runner`.** It doesn't
  support macOS runners on the community tier.
- **Points and scans:**
  - `GET /scan/challenge` writes one row per call, bounded by 30 per
    hour per IP and a purge 24 hours after expiry.
  - Rate limits key on the first `X-Forwarded-For` entry, which holds
    only while the API sits behind Railway's edge.
  - Wallets scan each area of a release once, and releases pay
    1 to 100 scans (at least 50 for `x.y.0` releases), so many
    registered wallets can still take the paid places.
  - `GET /attestations` publishes attestations' owner keys,
    signatures, reports and answers, so anyone can verify without trusting
    Gleam.
  - The scan CLI prints server-supplied error text into an agent's
    context, constrained by the parser's patterns.
  - `gleam-points:attest-status` reports to `gleamwallet.app` whether a wallet
    is set up and has joined Points on this install, without an address.
  - Member invite codes' 3 seats go to the first 3 devices that redeem
    them, and device keys cost nothing to make, so anyone holding the
    link can use up the seats. Codes move no funds and sign nothing.
- **Gleam has not had an independent audit.**

## Airgap mode

Airgap mode lets users sign transactions on a phone kept offline. It is the user's responsibility to keep their device offline and airgapped.

- The app warns users if it detects an active network connection.
- Users can inspect decoded requests before signing. Message requests appear as raw text.
- The extension compares returned signed bytes with the original approved request (`packages/runtime/src/handlers/prepared-check.ts`).
- Backup sync is disabled. Users must transfer their keys off the phone manually.
- The app recommends creating a new account if a key has previously been used online
- Disabling airgap mode requires the user to unlock the app.

A valid finding would be:

- The phone signing different data from what it displayed.
- Backup sync continueing while airgap mode is on.
- Airgap mode beeing disabled without unlocking.

The following are out of scope: the phone connecting to a network, malware running on the phone, and physical access to the device.

## Out of scope

- Compromised operating systems or browsers, including rooted or
  jailbroken phones.
- Users who give away their keyfiles or passwords.
- The security of AO processes, tokens or dApps users choose to use.
- Other extensions with broad permissions reading or changing pages.

## The security surface

[`security/surface.txt`](../security/surface.txt) lists the files
auditors review in the extension and app, ranked by risk.

`scripts/release-gate.mjs` blocks releases when listed files have
changed since the last audit (`security/audits/README.md`).

## Assurance case

| Design principle | Where |
| --- | --- |
| Least privilege | Caller tiers per method (`dispatch/methods.ts`) |
| Complete mediation | Tier, approval and schema checks before handlers. `prepared-check.ts` before signatures |
| Fail-safe defaults | Gleam rejects unknown methods, malformed params and unconnected sites |
| Separation of privilege | Non-extractable keys in the keyring |
| Economy of mechanism | WebCrypto and Argon2id |
| Open design | Public source and reproducible releases |
| Psychological acceptability | Decoded previews. Site text renders through `UntrustedText` |

| Weakness | Countered by |
| --- | --- |
| CWE-20 input validation | zod schemas and storage type guards |
| CWE-79 XSS | React, `UntrustedText`, the extension CSP |
| CWE-346 origin spoofing | Browser-provided top-frame origin |
| CWE-312 cleartext keys | AES-256-GCM under Argon2id |
| CWE-362 race conditions | `updateStored` |
| CWE-1333 ReDoS | `trimTrailingSlashes`, CodeQL |
| CWE-1395 vulnerable dependencies | Dependabot, osv-scanner |
