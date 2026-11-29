# Experience spec: flows and behavior

Flows and behavior come from the `ao-wallet` sibling repo's
`screens/TODO.md`. Visual identity (palette, typography, spacing) lives in
that repo's `brand/` folder and its 16 HTML mockups under `screens/`. The
ui layer reads them directly.

## Surfaces

`App({ layout, initialView })` mounts in four places:

- **Popup:** default, about 360–440px wide.
- **Side panel:** tall, flexible, persistent nav.
- **Approval:** its own `chrome.windows.create` window for connection and
  signing requests. A popup closes on focus loss and would drop a pending
  request.
- **Fullscreen:** Phase 2+, not built.

Surfaces differ in outer frame and a few affordances. Everything below
the shell is shared.

## Risk-tiered confirmation

Three tiers set how much friction a screen adds:

- **Routine:** no or light confirmation. Composing a send, browsing
  activity.
- **Consequential:** one review screen, full address, neutral colors.
  Normal send or upload reviews, connection requests.
- **Irreversible:** explicit acknowledgment of a named risk. This tier
  alone gets the warning-red accent: lookalike recipients, unknown token
  scale, unreadable token transfers, unchecked recipients, unlimited
  grants, wallet removal without a backup, the "forgot password" reset.

First-seen addresses get an orange caution notice (`caution` tokens), so
red keeps meaning danger.

Consequential and Irreversible screens open with the specific consequence
in plain language, not a generic "Are you sure?".

## Flow: Onboarding

1. Welcome (no wallet): Create or Import. No network calls yet.
2. Create: set the vault password (10-character minimum, blocklist,
   confirm field). Gleam generates the JWK client-side, encrypts it
   immediately and offers a skippable backup download.
   Import: file drop or pasted JSON, validated against the JWK shape,
   then the same password screen.
3. Wallet ready. Guide users to the main screen.

## Flow: Unlock

Shown when the wallet is locked: manual "Lock", auto-lock timeout, or the
first popup open after install or browser restart. One password field,
one "Unlock" button, no per-wallet identity. Wrong-password errors give a
next step, no apology. A quiet "Forgot password?" link leads to the full
reset (Irreversible), which names exactly what gets wiped.

## Flow: Send AR

1. Recipient and amount (Routine): address input (paste or scan), token
   picker (AR and AO tokens from balances), amount with max button,
   inline address-format validation, no fee yet.
2. Review and confirm (Consequential; Irreversible for lookalike or
   unchecked recipients; first-seen addresses get the orange notice): full
   address, amount, fee, total. Open with the consequence ("You're
   sending 12 AR to `<address>`. This can't be undone."). One primary
   action, "Sign and send".
3. Success: an optimistic local entry appears immediately and stays
   pending until the gateway confirms. Link to ViewBlock.

## Flow: Receive

One screen (Routine): QR code, full address, one-tap copy.

## Flow: Tokens and activity

- Token lists and per-token detail (balance, USD value, send and receive
  shortcuts, filtered activity) use the main screen's row style.
- All-activity merges the local log and the gateway query, most recent N.
  Truncated addresses are fine in this glanceable list. Rows show status
  (pending, confirmed, failed) inline. The row's explorer link is the
  detail view: full tx id, tags and decoded-data preview on the
  gateway's site.
- Empty states: one dry line, at most a simple geometric mark, never
  warning-red.

## Flow: Upload

1. Compose (Routine): file, text or JSON input, live tag editor, a
   byte-cap warning with the actual count, optional UDL license picker.
2. Review and confirm (Consequential): runs the pre-upload secret scan. A
   match overrides the primary action and names the match ("This looks
   like a private key. Uploads are public and permanent — remove it
   before continuing."). Shows cost and final tags.
3. Success: tx id, link to the uploaded content, link to ViewBlock.

## Flow: dApp connection request

A page calling `connect()` triggers it. The screen shows the origin and
requested scopes in plain nouns ("Bazar wants to: see your address, and
spend up to 50 AO. Nothing else."), with approve and reject. Scopes
without a spending limit use Irreversible framing and say so. Approval
writes a Grant to per-origin permission storage.

## Flow: Signing approval

The highest-stakes screen. It opens in its own window for each
sign, dispatch, signDataItem and batchSignDataItem request from a
connected origin. It shows recipient, amount, fee, decoded-data preview,
tags and the SHA-256 hash of the signing payload (monospace, with its
own copy button). Maximum clarity, no cleverness, consequence first.
If no wallet exists when a request arrives, onboarding opens in place and
returns to the pending request afterward.

## Flow: Connected apps (settings)

A per-origin list of Grants with scope and expiry inline, and a revoke
action per row. Revoking ends all access the Grant covered.

## Flow: Wallet management

- **Wallet switcher:** stored wallets (address, name, method icon),
  switching, and an "add wallet" entry to the Create or Import choice.
- **Settings home:** a plain list (network and peers, auto-lock,
  connected apps, about and export) with sentence-case labels and text on
  every affordance.
- **Network and peers:** editable AO-Core and HyperBEAM peer list with
  add, remove, per-peer enable toggle and apply-to-switch-endpoint.
- **Rename and remove:** renaming changes local metadata only. Removing a
  wallet without a confirmed backup is Irreversible and names the risk.

## Cross-cutting states

- **Network error or unreachable gateway:** a shared banner or inline
  state with the next step first and no apology.
- **Loading:** skeleton placeholders matching the final layout. A thin
  animated indicator appears only where unavoidable, such as a pending
  tx. Everything has a static fallback under `prefers-reduced-motion`.

## Reference material

The sibling repo's `screens/` folder holds one mockup per flow:
`onboarding.html`, `unlock-screen.html`, `send-flow.html`,
`receive-screen.html`, `tokens-activity.html`, `upload-flow.html`,
`connection-request.html`, `signing-approval.html`, `connected-apps.html`,
`wallet-switcher.html`, `settings-home.html`, `network-peers.html`,
`wallet-detail.html`, `lock-settings.html`, `cross-cutting-states.html`
and the shared tokens in `shared.css`. They are structural and visual
reference for the ui layer.
