# Experience spec: flows and behavior

Flows come from the `ao-wallet` sibling repo's `screens/TODO.md`. Palette,
typography and spacing live in that repo's `brand/` folder and its 16 HTML
mockups under `screens/`.

## Surfaces

`App({ layout, initialView })` mounts in four places:

- **Popup:** default, about 360–440px wide.
- **Side panel:** tall, flexible, persistent nav.
- **Approval:** its own `chrome.windows.create` window for connection and
  signing requests. A popup closes on focus loss and would drop a pending
  request.
- **Fullscreen:** Phase 2+, not built.

Surfaces differ in outer frame and a few controls.

## Risk-tiered confirmation

- **Routine:** no or light confirmation. Composing a send, browsing
  activity.
- **Consequential:** one review screen with the full address in neutral
  colors. Send and upload reviews, connection requests.
- **Irreversible:** the user acknowledges a named risk. Only this tier
  uses warning-red:
  - Lookalike recipients
  - Unknown token scale
  - Unreadable token transfers
  - Unchecked recipients
  - Unlimited grants
  - Wallet removal without a backup
  - The "Forgot password?" reset

First-seen addresses show an orange caution notice (`caution` tokens), so
red keeps meaning danger.

Consequential and Irreversible screens open with the specific consequence,
not a generic "Are you sure?".

## Flow: Onboarding

1. **Welcome:** Create or Import. No network calls yet.
2. **Create or import:**
   - Create: set the vault password (10-character minimum, blocklist,
     confirm field). Gleam generates the JWK on the device and encrypts it
     immediately. The backup download is skippable.
   - Import: drop a file or paste JSON. Gleam validates the JWK shape,
     then shows the password screen.
3. **Wallet ready:** opens the main screen.

## Flow: Unlock

The screen appears after:

- The "Lock" button
- The auto-lock timeout
- The first popup open after install or browser restart

It has a password field and an "Unlock" button, and shows no wallet
identity. A wrong password shows the next step, without an apology.

"Forgot password?" leads to the full reset (Irreversible), which lists what
it wipes.

## Flow: Send AR

1. **Recipient and amount** (Routine):
   - Address input (paste or scan)
   - Token picker (AR and AO tokens from balances)
   - Amount field with a max button
   - Inline address-format validation

   No fee yet.
2. **Review** (Consequential):
   - Full address
   - Amount
   - Fee
   - Total

   It opens with the consequence: "You're sending 12 AR to `<address>`.
   This can't be undone." The primary button is "Sign and send".

   Lookalike and unchecked recipients make it Irreversible. First-seen
   addresses show the orange notice.
3. **Success:** an optimistic entry appears in the local log and stays
   pending until the gateway confirms. Links to ViewBlock.

## Flow: Receive

QR code, full address and a copy button (Routine).

## Flow: Tokens and activity

- Token lists and token detail use the main screen's row style. Detail
  shows balance, USD value, send and receive shortcuts and filtered
  activity.
- All-activity merges the local log and the gateway query, most recent N.
  Addresses are truncated and rows show status inline (pending, confirmed,
  failed).
- A row's explorer link opens the gateway's detail view: full tx id, tags
  and decoded-data preview.
- Empty states show one short line and at most a simple geometric mark,
  without warning-red.

## Flow: Upload

1. **Compose** (Routine):
   - File, text or JSON input
   - Live tag editor
   - Byte-cap warning with the actual count
   - Optional UDL license picker
2. **Review** (Consequential): cost and final tags.

   Gleam scans the content for secrets first. A match replaces the primary
   action and names the match: "This looks like a private key. Uploads are
   public and permanent — remove it before continuing."
3. **Success:** tx id, links to the uploaded content and ViewBlock.

## Flow: dApp connection request

A page calling `connect()` opens the screen. It shows the origin and the
requested scopes in plain nouns: "Bazar wants to: see your address, and
spend up to 50 AO. Nothing else." Users approve or reject.

Scopes without a spending limit use Irreversible framing and say so.
Approval writes a Grant to per-origin permission storage.

## Flow: Signing approval

A connected origin opens an approval window for each of these requests:

- `sign`
- `dispatch`
- `signDataItem`
- `batchSignDataItem`

The window opens with the consequence and shows:

- Recipient
- Amount
- Fee
- Decoded-data preview
- Tags
- SHA-256 hash of the signing payload, in monospace with a copy button

If no wallet exists, onboarding opens in place and returns to the pending
request afterward.

## Flow: Connected apps (settings)

Grants are listed by origin with scope and expiry. Each row has a revoke
button, which ends all access the Grant covered.

## Flow: Wallet management

- **Wallet switcher:** stored wallets with address, name and method icon,
  and an "add wallet" entry to the Create or Import choice.
- **Settings home:** a plain list with sentence-case labels and text on
  every control: network and peers, auto-lock, connected apps, about and
  export.
- **Network and peers:** an editable list of AO-Core and HyperBEAM peers.
  Users add, remove and enable or disable peers, and apply the list to
  switch the endpoint.
- **Rename:** changes local metadata only.
- **Remove:** without a confirmed backup, Irreversible and names the risk.

## Cross-cutting states

- **Network error or unreachable gateway:** a shared banner or inline
  state that shows the next step first, without an apology.
- **Loading:** skeleton placeholders match the final layout. A thin
  animated indicator appears only where unavoidable, such as a pending tx.
- **Reduced motion:** animations have a static fallback under
  `prefers-reduced-motion`.

## Reference material

The sibling repo's `screens/` folder holds one mockup per flow, and the
shared tokens in `shared.css`:

- `onboarding.html`
- `unlock-screen.html`
- `send-flow.html`
- `receive-screen.html`
- `tokens-activity.html`
- `upload-flow.html`
- `connection-request.html`
- `signing-approval.html`
- `connected-apps.html`
- `wallet-switcher.html`
- `settings-home.html`
- `network-peers.html`
- `wallet-detail.html`
- `lock-settings.html`
- `cross-cutting-states.html`
