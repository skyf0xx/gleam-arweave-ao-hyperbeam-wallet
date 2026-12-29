# By design

Gleam follows **informed security**. It defaults to the stronger
guarantee, and users can turn it off once they know the risk.

Flag an issue when Gleam hides the risk, hides the current setting or
changes the setting without users.

## Design choices

- **Users can set auto-lock to "never".**
  - _Still a finding if:_
    - Pages, links, messages or content scripts change the timeout.
    - The timeout changes on update.
    - Vaults with password-encrypted keys stay usable past the timeout.
    - In the extension, such vaults stay usable past a screen lock with
      any timeout but "never".
- **The password policy requires 12 characters and checks a blocklist.**
  - _Still a finding if:_
    - Vaults end up protected by shorter or blocklisted passwords.
    - New envelopes use weaker parameters than the Argon2id and
      AES-256-GCM settings in [How Gleam stores keys](key-storage.md).
- **Key export saves an unencrypted keyfile after users enter the password.**
  - _Still a finding if:_
    - Gleam saves or returns the keyfile without the correct password.
    - The keyfile reaches the popup, content scripts, pages or the dApp
      view, or pages can make Gleam save it.
    - Other extensions can read the key from the download.
    - The extension's download history keeps the key after a download
      ends.
    - The app's copy outlives the share sheet past the next start.
- **Gleam allows plain `http://` on loopback.**
  - _Still a finding if_ plain-http origins with other hostnames, such as
    `foo.localhost`, LAN addresses and public hosts, connect, read
    addresses or balances, or open approvals.
- **Gleam rejects `privateHash` and `signature`.**
  - _Still a finding if:_
    - Either method resolves.
    - Methods return values derived from private key material, other than
      signatures or decryptions users approved.
    - Pages get RSA-PSS signatures over bytes they chose without Gleam
      hashing or encoding them.
- **Gleam signs files over 512 KB without seeing their contents.** The
  site supplies the hash.
  - _Still a finding if:_
    - Requests signed this way name a recipient or move AR or tokens.
    - Approvals omit that the contents are too large to display.
    - Sites get a smaller request signed by its hash.
- **A site's connection follows the active wallet.**
  - _Still a finding if:_
    - Sites with only "See your address" learn the addresses of wallets
      that weren't active while they were connected, or the list that
      "See all your wallets" covers.
    - Approvals name different wallets from the signing wallets.
- **Signed transactions and data items include the signer's public key.**
  - _Still a finding if_ sites learn addresses without a signature users
    approved, or signed results carry a different wallet's key than the
    approval named.
- **Connected sites can ask whether a token is in the wallet's list.**
  - _Still a finding if_ sites without grants get answers, or calls
    return more than that one bit per process id.
- **The content security policy allows any https host.**
  - _Still a finding if:_
    - Code from remote sources runs in extension pages, the service
      worker, the wallet WebView or the runtime worker.
    - Gleam sends or receives wallet data over a non-https connection.
- **Dependency advisories that affect only development tools** (`elliptic`, `css-what` 6, `domutils` 3, `parse5` 7, `plist` 3).
  `osv-scanner.toml` lists them.
  - _Still a finding if:_
    - `.output/chrome-mv3` or `apps/mobile/dist` contains code from them.
    - Shipped code signs or verifies with ECDSA or PKCS#1 v1.5.
    - A patched version that the dependent accepts exists.
- **Advisories in the certificate, TLS, HTTP and base64 decoding code of `node-forge` 1.4.5.** Gleam derives a recovery phrase's RSA key with forge and calls only its key generation, HMAC and raw byte encoding.
  `osv-scanner.toml` lists them until 2027-01-05. A fixed release must be three days old before Gleam takes it.
  - _Still a finding if:_
    - Gleam runs forge code that one of the advisories names.
    - A release after 2027-01-05 ships `node-forge` 1.4.5.
