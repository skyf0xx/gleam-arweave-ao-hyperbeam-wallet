# Security practices

How Gleam is built, tested and released, which dependencies it uses, and who can change it.

See the [threat model](THREAT_MODEL.md) for threats,
[SECURITY.md](../SECURITY.md) for reporting and
[incident response](INCIDENT_RESPONSE.md) for incidents.

## Goals

1. Private keys remain within the wallet.
2. Users approve every request before Gleam signs, decrypts or sends data.
3. Releases are built from signed tags on `master`, reviewed against the
   security surface and reproducible by anyone.

## Code changes

Changes to `master` go through pull requests with passing checks and
signed commits. Force pushes and branch deletion are blocked, including
for admins. [CODEOWNERS](../.github/CODEOWNERS) defines code ownership.
Reviews become mandatory when another maintainer joins.

PR checks:

| Check                                     | What it catches                                                                                                   |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| ESLint + Gleam rules (`eslint-rules/`)    | Unsafe text rendering, storage races, dynamic imports and security boundary violations                            |
| TypeScript (`tsc`) across all 12 projects | Type errors and missing translations across languages                                                             |
| dependency-cruiser (`pnpm deps:check`)    | Imports that break a boundary (`core` reaching `chrome.*`, the page script reaching the wallet) and import cycles |
| Vitest, with fast-check property tests    | Broken behaviour, including ANS-104 bytes that differ from `@dha-team/arbundles`                                  |
| Security surface closure (`security/`)    | Files that key, signing or page-boundary code imports but `security/surface.txt` doesn't list                     |
| `pnpm check:bundles`                      | Built scripts that differ from their allowlists or contain unexpected code                                        |
| Playwright smoke test                     | Failures when the built extension loads and runs in Chromium                                                      |
| web-ext lint                              | Manifest and bundle problems                                                                                      |
| CodeQL, Semgrep                           | Vulnerabilities in the TypeScript, the Kotlin and Swift shells, and the workflows                                 |
| mobsfscan                                 | Insecure settings and code in the Kotlin and Swift shells and the Android manifest                                |
| osv-scanner, dependency-review            | Known vulnerabilities in locked dependencies and in the ones a PR adds                                            |
| Socket                                    | Dependency updates that add install scripts, network or shell access, or obfuscated code                          |
| gitleaks (also pre-commit)                | Committed secrets                                                                                                 |
| zizmor                                    | Unsafe GitHub Actions workflows                                                                                   |
| Gradle wrapper validation                 | Tampered `gradle-wrapper.jar` files in the Android project                                                        |

A weekly Stryker run injects bugs into `core/signer`, `core/vault` and
`runtime/dispatch`. It fails when tests miss them.

## Dependencies

- pnpm installs exactly what the lockfile lists. It rejects versions
  under three days old (`minimumReleaseAge`) and versions with weaker
  provenance than earlier ones (`trustPolicy: no-downgrade`).
- Dependabot proposes updates weekly and holds new releases back seven
  days. Patch and minor updates to development dependencies merge
  automatically. Production dependencies, the bundler group and GitHub
  Actions need review.
- Workflows pin actions to commit SHAs. Release jobs run harden-runner
  and allow outbound traffic only to named hosts.
- Each GitHub Release includes CycloneDX SBOMs for the extension and the
  app (`gleam-<shell>-<version>.cdx.json`) that list the bundled packages.

## Staying current

Dependabot alerts and the Web Store's policy emails go straight to the
maintainer. Security notices also arrive from:

- Node.js (`nodejs-sec` list)
- Capacitor, pnpm, arweave-js, AO, HyperBEAM, node-forge and hash-wasm
  (published GitHub advisories)

## Third-party code

Third-party code in the shipped wallet:

| Package                                                                                              | Used for                                                                               |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `arweave`                                                                                            | Transaction building and gateway calls                                                 |
| `hash-wasm`                                                                                          | Argon2id hashing of the vault password                                                 |
| `node-forge`                                                                                         | Generating RSA keys from recovery phrases, matching other Arweave wallets              |
| `zod`                                                                                                | Parsing all input from pages, the network and storage                                  |
| `react`, `react-dom`, `@tanstack/react-query`, `@tanstack/react-query-persist-client`                | The UI, its server state and the cache between opens                                   |
| `@radix-ui/react-slot`, `vaul`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge` | UI primitives and styling                                                              |
| `qr-code-styling`, `qrcode-generator`, `jsqr`                                                        | Drawing and reading QR codes                                                           |
| `@keystonehq/bc-ur-registry-arweave`, `@ngraveio/bc-ur`                                              | Keystone hardware wallet messages                                                      |
| `@dicebear/core`, `@dicebear/styles`, `flag-icons`                                                   | Avatars and language flags                                                             |
| `tldts`                                                                                              | Extracting the site from a URL with the Public Suffix List                             |
| `@webext-core/messaging`, `vite-plugin-node-polyfills`                                               | Extension messaging and the Node built-ins `arweave` expects                           |
| `@capacitor/*`, `@capacitor-community/*`, `@capgo/capacitor-native-biometric`, `comlink`             | The iOS and Android shell: storage, biometrics, the privacy screen, the runtime worker |

## Releases

1. Releases are signed, annotated tags `v<version>` on `master`.
2. The release gate blocks a tag when no audit exists at
   `security/audits/v<version>.md`, when security-surface files changed
   since the audited commit, or when a critical or high finding stays
   open.
3. CI builds the extension zip and the app's web bundle. It does not
   hold signing keys or store credentials. It attests the zip's build
   provenance and publishes the zip, the attestation bundle, a hash
   manifest and the SBOMs.
4. The maintainer rebuilds the tag locally (`scripts/verify-release.sh`),
   signs the zip when its hash matches the CI build and uploads it by
   hand. The app gets signed when its web bundle's hash matches the
   manifest. The stores re-sign the native iOS and Android shells, so
   only the web bundle is reproducible.
5. MobSF scans an unsigned build of the app before signing. The release
   stops on any high or warning finding that
   `apps/mobile/mobsf-baseline.json` doesn't list with a reason.

## Cryptography

Gleam uses WebCrypto for key operations where possible. It does not
implement its own ciphers or signature schemes.
[Key storage](threat-model/key-storage.md) lists the parameters.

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

One maintainer holds every account below. CI's only secret is the
per-run `GITHUB_TOKEN`. Signing keys and API keys live in one KeePassXC
database on the maintainer's machine, which opens only for the steps
that use them. Every account signs in with a passkey, directly or
through a GitHub or Google sign-in that uses one.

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
