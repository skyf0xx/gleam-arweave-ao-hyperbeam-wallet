# Known limitations

Accepted risks, ranked by risk within each group.

## Project

- **Gleam has not had an independent audit.**

## Keys and devices

- **Leaving the app or locking the phone doesn't lock Gleam.** Keys stay
  in memory until auto-lock.
- **On Android, dApp pages share a renderer process with the wallet.**
  An exploit in a page can reach the wallet's memory.
- **The stored query cache is plaintext.** It shows balances and activity
  without unlocking.
- **Hardware wallets sign part of the API.** Some dApp calls fail on them.
- **iOS allows screenshots of the import screens.**
- **An APK install can't update to the Play Store build.** Moving over
  means uninstalling, which deletes vaults that aren't backed up.

## Network data

- **Gleam doesn't vet failover peers.** They see the wallet address and
  can return wrong balances.
- **Pending figures trust the nodes Gleam ships with.** Balances can show
  wrong pending amounts.
- **Prices are display only.** Fiat figures and collectible listings can
  be wrong.
- **A dApp's L1 token transfer can lose its quote.** The transfer fails
  after approval.

## App links and dApp view

- **Cross-origin iframes can set the text of the "Open in another app?"
  prompt.**
- **Attest links opened while the app is locked show as approval sheets
  after the next unlock.**
- **The approval sheet doesn't wait for the native dApp view to hide.**
  The view receives taps meant for the sheet.
- **Invite links redeem their codes without a tap.**

## Translations and errors

- **Translations are machine-written** and not reviewed by native
  speakers.
- **Translated errors match whole messages.** Some errors show in
  English.

## Points and scans

- **Many registered wallets can take the paid scan places.**
- **Anyone holding an invite link can use up its seats.**
- **`GET /attestations` publishes owner keys, signatures, reports and
  answers.**
- **`gleam-points:attest-status` tells `gleamwallet.app` whether a wallet
  has joined Points on this install.**
- **`GET /scan/challenge` writes one row per call.**
- **The scan CLI prints server-supplied error text into an agent's
  context.**

## Build and CI

- **The Swift CodeQL job runs without `harden-runner`.**
