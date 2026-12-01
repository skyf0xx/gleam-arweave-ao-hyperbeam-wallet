# Trust boundaries

The runtime holds unlocked keys and signs.

```text
 dApp page (untrusted)
        │
 relay
        │
 runtime (trusted)
        │
 wallet UI (trusted)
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
  - Extension: content scripts run in the top frame only.
  - App: Gleam accepts only top-frame messages with valid http(s)
    origins.
- **Page methods:** Pages can call only page methods, a list separate from
  key and approval methods. The dispatcher checks it before handlers run
  (`PROVIDER_SURFACE_METHODS`).
- **Connections:** Sites need an approved connection to read anything.
  Users revoke connections in Settings → Connected apps.
