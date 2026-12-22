# Gleam threat model

Gleam is a Chrome extension and an iOS and Android app. All three share
the same core and runtime.

To report a vulnerability, see [SECURITY.md](../SECURITY.md).

## What Gleam protects

1. **Keyfiles:** Vault-encrypted RSA-4096 keyfiles that sign
   transactions.
2. **User approval:** Gleam signs only transactions that users approve
   in the UI.
3. **Privacy:** The sites users connect to and the addresses linked to
   them. See [network connections](threat-model/network-connections.md).

## Architecture and trust boundaries

```text
 dApp page (untrusted)
        │
 relay
        │
 runtime (trusted)
        │
 wallet UI (trusted)
```

Before a handler runs, the dispatcher checks each call's caller tier,
origin and method (`packages/runtime/src/dispatch/methods.ts`). See
[trust boundaries](threat-model/trust-boundaries.md).

## Keys and signing

- **Keys:** The vault encrypts keyfiles with AES-256-GCM under an
  Argon2id key. Unlocked keys are non-extractable and stay in memory. See
  [key storage](threat-model/key-storage.md).
- **Signing:** Site requests show a decoded preview in the approval UI.
  Gleam checks the bytes it signs against the approved request. See
  [signing and approvals](threat-model/signing-approvals.md).
- **Airgap mode:** Sign transactions on an offline phone. See
  [Airgap mode](threat-model/airgap.md).

## Attackers

Details and mitigations: [attackers](threat-model/attackers.md).

1. Malicious websites or dApps
2. Phishing sites or fake approvals drawn in a page
3. Compromised npm dependency
4. Malware on the user's computer or phone
5. Thief with the phone, or someone at an unlocked phone
6. Hijacked store account
7. Lying gateway, AO unit, HyperBEAM peer or price API

## By design

Settings that weaken a guarantee default to the stronger one and show the
risk. See [By design](threat-model/by-design.md).

## Audit

[Read audit report](../security/audits/external/)

## Known limitations

The four biggest risks. [All limitations](threat-model/known-limitations.md).

- **Keys stay unlocked until auto-lock,** even after the phone locks or
  the app goes to the background.
- **Android dApp pages share a renderer process with the wallet.**
- **The query cache is plaintext** and holds balances and activity.
- **Hardware wallets support only part of the API.**

## Out of scope

- Compromised operating systems or browsers, including rooted or
  jailbroken phones.
- Users who give away their keyfiles or passwords.
- AO processes, tokens and dApps that users choose to use.
- Other extensions with broad permissions that read or change pages.

## Security surface

[`security/surface.txt`](../security/surface.txt) lists the files
auditors review, ranked by risk.

`scripts/release-gate.mjs` blocks
releases when listed files changed since the last audit.

The
[assurance case](threat-model/assurance-case.md) maps common weaknesses
to their controls.
