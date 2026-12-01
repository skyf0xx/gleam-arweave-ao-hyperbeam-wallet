# Signing and approvals

- **Signing, decryption and transfer requests from sites open the approval
  UI** with a preview decoded from the request. The extension uses a
  separate window. The app uses a sheet with the dApp view hidden, and
  requests that arrive meanwhile wait their turn.
- **The runtime signs its stored copy of the request.** The preview and
  the signed bytes come from the same object, and
  `packages/runtime/src/handlers/prepared-check.ts` compares them before
  any signer runs.
- **A security phrase marks Gleam's screens.** Pages can't read Gleam's
  storage, so fake approvals drawn in a page can't show it.
- **On Android, other apps can't tap Approve through an overlay.** While
  the approval sheet is up, Gleam hides other apps' overlays and drops
  taps that start under other windows.
- **Gleam rejects Gleam Points payloads from sites** before approvals open
  (`packages/runtime/src/dispatch/methods.ts`).
- **No setting approves automatically.**
- **Requests expire:**
  - 5 minutes (15 for hardware wallets).
  - 20 minutes for scan attestations from the Gleam site (30 for hardware
    wallets).
