# Network connections and data sharing

Gleam uses these external services:

- **Arweave gateways:** `arweave.net` by default, plus fallback gateways
  and gateways users set. They provide balances and history and accept
  posted transactions.
- **Arweave bundler:** `up.arweave.net` receives transactions that sites
  send through `dispatch`.
- **AO services and peers:**
  - `mu.ao-testnet.xyz` receives AO messages, `cu.ao-testnet.xyz` returns
    results and `state.forward.computer` provides AO state.
  - HyperBEAM peers provide token balances and accept signed transactions
    that gateways can't take. Reads fall back to a shipped community list
    and to nodes discovered daily from on-chain location records.
- **Gleam services:**
  - `api.gleamwallet.app` receives token ids for prices and relays them to
    CoinGecko and CoinPaprika.
  - `api.gleamwallet.app` receives the wallet address, a signed proof of
    ownership and a device id for Gleam Points.
  - `gleamwallet.app` serves announcements, the newest release per
    platform, and the extension's welcome and uninstall pages.
- **Vault backups (optional):** Google Drive on the extension and
  Android, CloudKit on iOS.

Keys and passwords leave the device only in vault backups (encrypted) and
in keyfiles users export (see [By design](by-design.md)). Gateways see the
addresses they are asked about.
