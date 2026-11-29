# Security practices

How Gleam is built, checked and released, what it depends on, and who
can change it. Threats are in [THREAT_MODEL.md](THREAT_MODEL.md),
reporting in [SECURITY.md](../SECURITY.md) and incidents in
[INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md).

## Goals

1. A private key never leaves the wallet.
2. Users approve requests before Gleam signs, decrypts or sends them.
3. Releases are built from a signed tag on `master`, reviewed against
   the security surface and reproducible by anyone.

## Code changes

`master` accepts changes only through pull requests with passing checks
and signed commits. Force pushes and branch deletion are blocked for
everyone, admins included. [CODEOWNERS](../.github/CODEOWNERS) documents
code-owner review. Reviews are optional until another maintainer joins.

PR checks:

| Check                                            | What it catches                                                                                        |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| ESLint, with Gleam's own rules (`eslint-rules/`) | Untrusted text rendered raw, storage read-modify-write races, dynamic imports, fence breaks            |
| `tsc` on all twelve projects                     | Type errors, a translation missing from any language                                                   |
| dependency-cruiser (`pnpm deps:check`)           | An import across a fence: `core` reaching `chrome.*`, the page script reaching the wallet, cycles      |
| Vitest, with fast-check property tests           | Behaviour, including ANS-104 bytes checked against `@dha-team/arbundles`                               |
| Security surface closure (`security/`)           | A file that key, signing or page-boundary code imports but that isn't listed in `security/surface.txt` |
| `pnpm check:bundles`                             | Built scripts match their allowlists and don't have extraneous or unexpected code                      |
| Playwright smoke test                            | The built extension loading and running in Chromium                                                    |
| web-ext lint                                     | Manifest and bundle problems                                                                           |
| CodeQL, Semgrep                                  | Static analysis of the TypeScript, the Kotlin and Swift shells, and the workflows                      |
| mobsfscan                                        | Insecure settings and code in the Kotlin and Swift shells and the Android manifest                     |
| osv-scanner, dependency-review                   | Known vulnerabilities in locked dependencies, and in a PR's new ones                                   |
| Socket                                           | A dependency update that adds install scripts, network or shell access, or obfuscated code             |
| gitleaks (also pre-commit)                       | Committed secrets                                                                                      |
| zizmor                                           | Unsafe GitHub Actions workflows                                                                        |
| Gradle wrapper validation                        | A tampered `gradle-wrapper.jar` in the Android project                                                 |

A weekly Stryker mutation run over `core/signer`, `core/vault` and
`runtime/dispatch` fails when tests stop catching injected bugs.

## Dependencies

- pnpm installs the lockfile frozen. It refuses versions under three
  days old (`minimumReleaseAge`) and versions published with weaker
  provenance than an earlier one (`trustPolicy: no-downgrade`).
- Dependabot proposes updates weekly and holds new releases back seven
  days. Patch and minor updates to development dependencies merge on their own.
  Production dependencies, the bundler group and GitHub Actions get a
  review.
- Actions pin to commit SHAs. Release jobs run harden-runner and block
  outbound traffic except to named hosts.
- Each GitHub Release carries CycloneDX SBOMs for the extension and the
  app (`gleam-<shell>-<version>.cdx.json`) listing the bundled packages.

## Staying current

Dependabot alerts and the Web Store's policy emails reach the
maintainer directly. The maintainer also gets security notices from:

- Node.js (`nodejs-sec` list)
- Capacitor, pnpm, arweave-js, AO, HyperBEAM, node-forge and hash-wasm
  (published GitHub advisories)

## Third-party code

Third-party code in the shipped wallet:

| Package                                                                                              | Used for                                                                               |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `arweave`                                                                                            | Transaction building and gateway calls                                                 |
| `hash-wasm`                                                                                          | Argon2id, the vault password hash                                                      |
| `node-forge`                                                                                         | Generating an RSA key from a recovery phrase, to match other Arweave wallets           |
| `zod`                                                                                                | Parsing every input from a page, the network and storage                               |
| `react`, `react-dom`, `@tanstack/react-query`, `@tanstack/react-query-persist-client`                | The UI, its server state, and that state's cache between opens                         |
| `@radix-ui/react-slot`, `vaul`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge` | UI primitives and styling                                                              |
| `qr-code-styling`, `qrcode-generator`, `jsqr`                                                        | Drawing and reading QR codes                                                           |
| `@keystonehq/bc-ur-registry-arweave`, `@ngraveio/bc-ur`                                              | Keystone hardware wallet messages                                                      |
| `@dicebear/core`, `@dicebear/styles`, `flag-icons`                                                   | Avatars and language flags                                                             |
| `tldts`                                                                                              | Finding the site in a URL, from the Public Suffix List                                 |
| `@webext-core/messaging`, `vite-plugin-node-polyfills`                                               | Extension messaging, and Node built-ins `arweave` expects                              |
| `@capacitor/*`, `@capacitor-community/*`, `@capgo/capacitor-native-biometric`, `comlink`             | The iOS and Android shell: storage, biometrics, the privacy screen, the runtime worker |

## Releases

1. Releases are signed, annotated tags `v<version>` on `master`.
2. The release gate blocks the tag without an audit at
   `security/audits/v<version>.md`, after security-surface changes since
   the audited commit, or with an open critical or high finding.
3. CI builds the extension zip and the app's web bundle without signing
   keys or store credentials. It attests the zip's build provenance and
   publishes the zip, the attestation bundle, a hash manifest and the
   SBOMs.
4. The maintainer rebuilds the tag locally (`scripts/verify-release.sh`),
   signs a zip whose hash matches the CI build and uploads it by hand.
   The app is signed only when its web bundle's hash matches the
   manifest. The stores re-sign the native iOS and Android shells, so
   those aren't reproducible.
5. MobSF scans an unsigned build of the app before signing. The release
   stops on high or warning findings missing from
   `apps/mobile/mobsf-baseline.json`, which gives each accepted finding a
   reason.

## Cryptography

Gleam uses WebCrypto for key operations where it can and implements no
cipher or signature scheme itself. Parameters are in
[THREAT_MODEL.md § How Gleam stores keys](THREAT_MODEL.md#how-gleam-stores-keys).

| Use                         | Algorithm                                           | Implementation                  |
| --------------------------- | --------------------------------------------------- | ------------------------------- |
| Arweave signatures          | RSA-PSS 4096, SHA-256                               | WebCrypto, non-extractable keys |
| Vault password hash         | Argon2id                                            | `hash-wasm`                     |
| Vault and backup encryption | AES-256-GCM                                         | WebCrypto                       |
| Passkey unlock              | WebAuthn PRF, HKDF-SHA-256                          | WebCrypto                       |
| Recovery phrase             | BIP-39 PBKDF2-HMAC-SHA-512, then RSA key generation | WebCrypto, `node-forge`         |
| Device identity for Points  | ECDSA P-256                                         | WebCrypto, non-extractable keys |
| dApp encrypt and decrypt    | RSA-OAEP, AES as the dApp requests                  | WebCrypto                       |

## Access

One maintainer holds all accounts below. CI holds no secrets beyond the
per-run `GITHUB_TOKEN`. Signing keys and API keys live in one KeePassXC
database on the maintainer's machine, unlocked only for the steps that
use them. All accounts sign in with a passkey, directly or through a
GitHub or Google sign-in that uses one.

| System                             | What it controls                                            | Credential                                                               |
| ---------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------ |
| GitHub repository (admin)          | Code, rulesets, releases, advisories                        | Maintainer account; commits and tags signed with an SSH key              |
| gleam-triage GitHub App            | Bot comments on PRs and advisories                          | App private key in KeePassXC; one-hour tokens                            |
| Chrome Web Store                   | The published extension                                     | Publisher account; CRX signing key in KeePassXC                          |
| Apple Developer, App Store Connect | The iOS app, TestFlight, the CloudKit container for backups | Account holder; API key in KeePassXC                                     |
| Google Play Console                | The Android app                                             | Maintainer account; service account key and upload keystore in KeePassXC |
| Google Cloud                       | The OAuth clients for Drive backup                          | Project owner                                                            |
| Vercel                             | gleamwallet.app and open.gleamwallet.app                    | Maintainer account                                                       |
| Cloudflare                         | DNS for gleamwallet.app                                     | Maintainer account                                                       |
| Railway                            | The Points server and its Postgres database                 | Maintainer account                                                       |
| Umami, Web3Forms                   | Site visit counts and the feedback form                     | Maintainer account                                                       |
