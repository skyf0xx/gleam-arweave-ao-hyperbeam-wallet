# Security Policy

Gleam is a wallet for Arweave and AO on Chrome, iOS and Android, and it
holds private keys. Report vulnerabilities privately.

[Read audit report](security/audits/external/)

- [Threat model](docs/THREAT_MODEL.md): how Gleam protects keys, with
  its trade-offs and limits.
- [Security surface](security/surface.txt): the files auditors review.
- [Security practices](docs/SECURITY_PRACTICES.md): how Gleam is built
  and released.
- [Incident response](docs/INCIDENT_RESPONSE.md): how Gleam handles
  reports and incidents.

## Reporting a vulnerability

Use [private vulnerability reporting](https://github.com/skyf0xx/gleam-arweave-ao-hyperbeam-wallet/security/advisories/new)
(Security tab → Report a vulnerability). Without a GitHub account, email
<kawess@gmail.com>.

The [report form](.github/VULNERABILITY_REPORT.yml) accepts Medium and
above. A report sent through the API uses the form's labels as
`### <label>` headings.

If you signed a [community scan](SCANS.md), add its attestation id.

## Severity

Severity follows the impact a report shows under realistic conditions. Reports
answer three questions:

1. **Attacker:** one row of the
   [threat model's attackers](docs/THREAT_MODEL.md#attackers).
2. **Loss:** pick one.
   - `key`: private keys or vault passwords leave the wallet.
   - `unapproved`: signatures or transfers that users didn't approve.
   - `mismatch`: the preview shows a recipient, amount, asset or
     authority that differs from the signed transaction, or omits one. A correct value
     that is easy to misread, such as a lookalike name, is `none`.
   - `control`: a control users set stops holding, such as a revoked
     site, the auto-lock or a passkey removal.
   - `disclosure`: sites learn addresses or other data without
     users' consent.
   - `lockout`: the wallet can't sign or unlock until users act.
   - `none`: none of these.
3. **Requires:** the conditions an attack needs beyond ordinary use.
   - `none`: nothing.
   - `one-click`: one approval of a prompt that looks normal.
   - `unusual`: a setting few users have, or a condition the attacker
     doesn't control, such as a browser restart. Malicious sites send
     requests of any shape, so request shape counts as ordinary.
   - `rare`: a one-time coincidence the attacker can't cause or retry,
     such as the worker stopping between two steps.

| Loss | Requires none | one-click | unusual | rare |
| --- | --- | --- | --- | --- |
| `key` | Critical | High | Medium | Medium |
| `unapproved` | Critical | High | Medium | Low |
| `mismatch`, `control` | High | High | Medium | Low |
| `disclosure`, `lockout` | Medium | Medium | Low | Low |
| `none` | Low | Low | Low | Low |

Docs mismatches, missing defence in depth and disclosure of non-secret
internals are `none`. Reports rated Medium or above earn a share of the
bounty pool (see [scan points](SCANS.md#points)).

## Scope

In scope:

- The extension (`apps/extension`), the iOS and Android app
  (`apps/mobile`) and the packages they ship (`packages/`).
- The release pipeline (`.github/workflows/release.yml` and the release
  scripts in `scripts/`).
- How Gleam handles hostile gateway and AO node responses.
- The vault backup's encryption, key wrapping, passkey wrapping and
  password policy.
- Dependency vulnerabilities that the Security tab doesn't list.

Out of scope:

- Bugs in Chrome, iOS, Android or hardware wallet firmware. Report those
  to the vendor.
- The gateways and AO nodes themselves, such as `arweave.net` and
  `ao-testnet.xyz`.
- Threats the [threat model](docs/THREAT_MODEL.md#out-of-scope) lists
  as out of scope, such as a compromised device.
- Traffic-volume denial of service, spam, social engineering and
  physical access.
- Findings that appear only in a development build.

Fixes ship in the latest release.

## Safe harbor

Good-faith research under this policy is authorized. Gleam won't take or
support legal action against you for it. Good faith means you:

- test only with wallets, devices and accounts you own.
- leave other people's funds and data alone.
- keep gleamwallet.app and the Points server working for others.
- keep the report private until its advisory is published.

If someone else takes legal action against you for such research, Gleam
will say publicly that it was authorized.

## Disclosure

- Gleam publishes Low findings once their fixes merge.
- Gleam publishes Medium and higher findings once the release with their
  fixes is live.
- If a finding is still unpublished 90 days after your report, you may
  publish it. Please give Gleam a week's notice.

## Response

| Step | Within |
| --- | --- |
| First reply | 3 business days |
| Reproduced and rated, or closed with the reason | 10 business days |
| Fix released: Critical | 7 days of the rating |
| Fix released: High | 30 days |
| Fix released: Medium | 60 days |
| Fix released: Low | The next release |

Gleam updates you at least every two weeks until the advisory is
published, and may ask you to check the fix before it ships. The
advisory credits you unless you ask to stay anonymous.
