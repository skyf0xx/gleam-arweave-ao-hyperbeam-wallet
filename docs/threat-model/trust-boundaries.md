# Trust boundaries

The runtime holds unlocked keys and signs.

```text
 dApp page (untrusted)      provider script (window.arweaveWallet)
        │ top frame supplies the origin
 relay                      forwards page calls
        │
 runtime (trusted)          dispatcher, handlers, approvals, keys
        │
 wallet UI (trusted)        Gleam's screens and approval UI
```

| Layer | Extension | App (iOS, Android) |
| --- | --- | --- |
| dApp page | Browser tab | Native dApp WebView with its own profile and data store |
| Relay | Content script (isolated world), top frame only | The dApp WebView's native message handler, which the wallet WebView forwards |
| Runtime | Background service worker | Worker the wallet WebView starts |
| Unlocked keys | Keyring offscreen document | Runtime worker's heap |
| Wallet UI | Popup, side panel, approval window, passkey window | Wallet WebView, which draws the approval sheet |

- **Callers:** The dispatcher gives each caller a tier.
  - Content scripts can send page calls and two read-only queries about
    their tab.
  - Gleam's own pages can export keys, create wallets and approve
    requests. In the app, the wallet WebView has that tier and dApp calls
    get the page tier.
- **Origins:** The top frame supplies the page's origin.
  - Both platforms reject sandboxed documents with opaque origins.
  - Extension: iframes get no content script.
  - App: Gleam drops subframe messages and origins that aren't valid
    http(s) origins.
- **Page methods:** Pages can call only page methods, a list separate from
  key and approval methods. The dispatcher checks it before handlers run
  (`PROVIDER_SURFACE_METHODS`).
- **Connections:** Sites need an approved connection to read anything.
  Users revoke connections in Settings → Connected apps.
