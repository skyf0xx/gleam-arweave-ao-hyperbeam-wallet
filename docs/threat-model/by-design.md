# By design

Gleam follows **informed security** for choices it leaves to users. It
defaults to the stronger guarantee that users can turn off after being aware of the risk.

Flag an issue if users aren't told the risk, can't
see the current setting, or the setting changes without them.

## Design Choices

- **Auto-lock can be set to "never".**
  - _Still a finding if:_
    - pages, links, messages or content scripts change the timeout,
    - the timeout changes on update,
    - vaults with password-encrypted keys stay usable past the timeout, or
    - in the extension, such vaults stay usable past a screen lock with
      any timeout but "never".
- **The password policy is 12 characters and a blocklist.**
  - _Still a finding if:_
    - vaults end up protected by shorter or blocklisted passwords, or
    - new envelopes use weaker parameters than those in
      [How Gleam stores keys](key-storage.md).
- **Key export saves an unencrypted keyfile once the password is given.**
  - _Still a finding if:_
    - Gleam saves or returns the keyfile without the correct password,
    - the keyfile reaches the popup, content scripts, pages or the dApp
      view, or pages can make Gleam save it,
    - the extension's download history keeps the key after a download
      ends, or
    - the app's copy outlives the share sheet past the next start.
- **Gleam allows plain `http://` on loopback.**
  - _Still a finding if_ plain-http origins with other hostnames, such as
    `foo.localhost`, LAN addresses and public hosts, connect, read
    addresses or balances, or open approvals.
- **Gleam rejects `privateHash` and `signature`.**
  - _Still a finding if:_
    - either method resolves,
    - methods return values derived from private key material, other than
      signatures or decryptions users approved, or
    - pages get RSA-PSS signatures over bytes they chose without Gleam
      hashing or encoding them.
- **A site's connection follows the active wallet.**
  - _Still a finding if:_
    - sites with only "See your address" learn the addresses of wallets
      that weren't active while they were connected, or the list that
      "See all your wallets" covers, or
    - approvals name different wallets from the ones that sign.
- **Signed transactions and data items include the signer's public key.**
  - _Still a finding if_ sites learn addresses without a signature users
    approved, or signed results carry a different wallet's key from the
    one the approval named.
- **Connected sites can ask whether a token is in the wallet's list.**
  - _Still a finding if_ sites without grants get answers, or any call
    returns more than that one bit per process id.
- **The content security policy allows any https host.**
  - _Still a finding if:_
    - code from remote sources runs in extension pages, the service
      worker, the wallet WebView or the runtime worker, or
    - Gleam sends or receives wallet data over a non-https connection.
- **Dependency advisories that touch only development tools** (`elliptic`,
  `minimatch`, `glob`). `osv-scanner.toml` lists them.
  - _Still a finding if:_
    - `.output/chrome-mv3` or `apps/mobile/dist` contains code from them,
    - shipped code signs or verifies with ECDSA or PKCS#1 v1.5, or
    - a patched version that the dependent accepts exists, which ends the
      ignore.
