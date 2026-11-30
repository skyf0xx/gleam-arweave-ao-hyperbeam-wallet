# Gleam threat model

Gleam ships as a Chrome extension and as an iOS and Android app that share
the same core and runtime.

To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## What Gleam protects

1. **Keyfiles:** Arweave RSA-4096 keyfiles (JWKs) hold the signing
   authority over users' AR, AO tokens and collectibles. The **vault**
   stores them encrypted.
2. **User approval:** Gleam signs, decrypts or sends only requests users
   approve in the **approval UI**: the extension's approval window or the
   app's approval sheet.
3. **Privacy:** The sites users connect to and the addresses linked to
   them. See [network connections](threat-model/network-connections.md).

## Architecture and trust boundaries

```text
 dApp page (untrusted)      provider script; window.arweaveWallet
        │ top frame supplies the origin
 relay                      passes page calls on
        │
 runtime (trusted)          dispatcher, handlers, approvals, keys
        │
 wallet UI (trusted)        Gleam's screens and approval UI
```

The dispatcher checks each call's caller tier, origin and method before a
handler runs (`packages/runtime/src/dispatch/methods.ts`). See
[trust boundaries](threat-model/trust-boundaries.md).

## Keys and signing

- **Keys:** The vault uses AES-256-GCM under an Argon2id key
  (`packages/core/src/signer/envelope.ts`). Unlocked keys are
  non-extractable WebCrypto keys in memory only. Hardware wallets keep
  keys on the device. See [key storage](threat-model/key-storage.md).
- **Signing:** Site requests open the approval UI with a preview decoded
  from the request. The runtime signs its stored copy after checking the
  bytes against the approved request
  (`packages/runtime/src/handlers/prepared-check.ts`). No setting
  approves automatically. See
  [signing and approvals](threat-model/signing-approvals.md).
- **Airgap mode** signs on an offline phone. See
  [airgap mode](threat-model/airgap.md).

## Attackers

Key threats are listed below. See
[attackers](threat-model/attackers.md) for details and mitigations.

1. Malicious websites or dApps
2. Phishing sites or fake approvals drawn in a page
3. Compromised npm dependency
4. Malware on the user's computer or phone
5. Thief with the phone or someone at an unlocked phone
6. Hijacked store account
7. Lying gateway, AO unit, HyperBEAM peer or price API

## By design

Gleam defaults to the stronger guarantee on settings users can weaken, and
tells them the risk. Entries: [By design](threat-model/by-design.md).

## Known limitations

Top five by risk. [All limitations](threat-model/known-limitations.md).

- **No independent audit.**
- **Locking the phone or leaving the app doesn't lock Gleam.** Keys stay unlocked until auto-lock.
- **Android dApp pages share a renderer process with the wallet.**
- **The query cache is plaintext.** It holds balances and activity, no
  keys.
- **Hardware wallets sign part of the API.**

## Out of scope

- Compromised operating systems or browsers, including rooted or
  jailbroken phones.
- Users who give away their keyfiles or passwords.
- The security of AO processes, tokens or dApps users choose to use.
- Other extensions with broad permissions reading or changing pages.

## Security surface

[`security/surface.txt`](../security/surface.txt) lists the files
auditors review, ranked by risk. `scripts/release-gate.mjs` blocks
releases when listed files changed since the last audit.

The
[assurance case](threat-model/assurance-case.md) maps common weaknesses
to their controls.
