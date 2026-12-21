# Signing and approvals

- **Signing, decryption and transfer requests from sites open the approval
  UI** with a preview decoded from the request. The extension uses a
  separate window. The app uses a sheet with the dApp view hidden, and
  requests that arrive meanwhile wait their turn.
- **The runtime signs its stored copy of the request.** The preview and
  the signed bytes come from the same object. A check compares them before
  any signer runs (`packages/runtime/src/handlers/prepared-check.ts`).
- **A security phrase marks Gleam's screens.** Pages can't read Gleam's
  storage, so fake approvals drawn in a page can't show it.
- **On Android, Gleam guards the approval sheet from other apps'
  overlays:**
  - Android 12 and later: Gleam hides the overlays and drops taps that
    start under other windows.
  - Android 10 and 11: Gleam drops taps while another window covers any
    part of the sheet.
- **Gleam rejects Gleam Points payloads from sites** before approvals open
  (`packages/runtime/src/dispatch/methods.ts`).
- **Approvals are manual.**
- **Requests expire:**
  - 5 minutes (15 for hardware wallets).
  - 20 minutes for scan attestations from the Gleam site (30 for hardware
    wallets).
