# Security practices

See the [threat model](THREAT_MODEL.md) for threats,
[SECURITY.md](../SECURITY.md) for reporting and
[incident response](INCIDENT_RESPONSE.md) for incidents.

## Goals

1. Private keys remain within the wallet.
2. Users approve requests before Gleam signs, decrypts or sends data.
3. Releases are built from signed tags on `master`, reviewed against the
   security surface and reproducible by anyone.

## Code changes

Changes to `master` go through pull requests with passing checks and
signed commits. Rulesets block force pushes and branch deletion, admins
included. [CODEOWNERS](../.github/CODEOWNERS) defines code ownership.
Reviews become mandatory when another maintainer joins.

PR checks:

| Check                                     | What it catches                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| ESLint + Gleam rules (`eslint-rules/`)    | • Unsafe text rendering<br>• Storage races<br>• Dynamic imports<br>• Security boundary violations                    |
| TypeScript (`tsc`) across all 12 projects | • Type errors<br>• Missing translations across languages                                                             |
| dependency-cruiser (`pnpm deps:check`)    | • Imports that break a boundary (`core` reaching `chrome.*`, the page script reaching the wallet)<br>• Import cycles |
| Vitest, with fast-check property tests    | • Broken behaviour<br>• ANS-104 bytes that differ from `@dha-team/arbundles`                                         |
| Security surface closure (`security/`)    | Files that key, signing or page-boundary code imports that `security/surface.txt` doesn't list                       |
| `pnpm check:bundles`                      | • Built scripts that differ from their allowlists<br>• Unexpected code in built scripts                              |
| Playwright smoke test                     | Failures when the built extension loads and runs in Chromium                                                         |
| web-ext lint                              | • Manifest problems<br>• Bundle problems                                                                             |
| CodeQL, Semgrep                           | • TypeScript vulnerabilities<br>• Kotlin and Swift shell vulnerabilities<br>• Workflow vulnerabilities               |
| mobsfscan                                 | Insecure settings and code in the Kotlin and Swift shells and the Android manifest                                   |
| osv-scanner, dependency-review            | • Vulnerable locked dependencies<br>• Vulnerable dependencies a PR adds                                              |
| Socket                                    | Dependency updates that add:<br>• Install scripts<br>• Network or shell access<br>• Obfuscated code                  |
| gitleaks (also pre-commit)                | Committed secrets                                                                                                    |
| zizmor                                    | Unsafe GitHub Actions workflows                                                                                      |
| Gradle wrapper validation                 | Tampered `gradle-wrapper.jar` files in the Android project                                                           |

A weekly Stryker run injects bugs into `core/signer`, `core/vault` and
`runtime/dispatch`. It fails when tests miss them.

## Dependencies

- pnpm installs exactly the versions the lockfile pins. It rejects
  versions under three days old (`minimumReleaseAge`) and versions with
  weaker provenance than earlier ones (`trustPolicy: no-downgrade`).
- Dependabot proposes updates weekly and holds new releases back seven
  days. Patch and minor updates to development dependencies merge
  automatically. Production dependencies, the bundler group and GitHub
  Actions need review.
- Workflows pin actions to commit SHAs. Release jobs run harden-runner
  and allow outbound traffic only to named hosts.
- GitHub Releases include CycloneDX SBOMs for the extension and the app
  (`gleam-<shell>-<version>.cdx.json`) that list the bundled packages.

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
| `arweave`                                                                                            | Building transactions and calling gateways                                                 |
| `hash-wasm`                                                                                          | Hashing the vault password with Argon2id                                                 |
| `node-forge`                                                                                         | Generating RSA keys from recovery phrases, matching other Arweave wallets              |
| `zod`                                                                                                | Parsing input from pages, the network and storage                                  |
| `react`, `react-dom`, `@tanstack/react-query`, `@tanstack/react-query-persist-client`                | Rendering the UI, managing its server state and caching between opens                                   |
| `@radix-ui/react-slot`, `vaul`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge` | Providing UI primitives and styling                                                              |
| `qr-code-styling`, `qrcode-generator`, `jsqr`                                                        | Drawing and reading QR codes                                                           |
| `@keystonehq/bc-ur-registry-arweave`, `@ngraveio/bc-ur`                                              | Handling Keystone hardware wallet messages                                                      |
| `@dicebear/core`, `@dicebear/styles`, `flag-icons`                                                   | Showing avatars and language flags                                                             |
| `tldts`                                                                                              | Extracting the site from a URL with the Public Suffix List                             |
| `@webext-core/messaging`, `vite-plugin-node-polyfills`                                               | Sending extension messages and providing the Node built-ins `arweave` expects                           |
| `@capacitor/*`, `@capacitor-community/*`, `@capgo/capacitor-native-biometric`, `comlink`             | Running the iOS and Android shell: storage, biometrics, the privacy screen and the runtime worker |

## Releases

1. Releases are signed, annotated tags `v<version>` on `master`.
2. The release gate blocks tags when:
   - The audit at `security/audits/v<version>.md` is missing.
   - Security-surface files changed since the audited commit.
   - Critical or high findings stay open.
3. CI builds the extension zip and the app's web bundle. It does not
   hold signing keys or store credentials. It attests the zip's build
   provenance and publishes:
   - The zip.
   - The attestation bundle.
   - A hash manifest.
   - The SBOMs.
4. The maintainer rebuilds the tag locally (`scripts/verify-release.sh`).
   When the hash matches the CI build, the maintainer signs the zip and
   uploads it by hand. The app gets signed when its web bundle's hash
   matches the manifest. The stores re-sign the native iOS and Android
   shells, so only the web bundle is reproducible.
5. MobSF scans an unsigned build of the app before signing. The release
   stops on high and warning findings unless
   `apps/mobile/mobsf-baseline.json` lists them with a reason.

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
| New recovery phrase         | 256 random bits, BIP-39 encoded                     | WebCrypto                       |
| Recovery phrase             | BIP-39 PBKDF2-HMAC-SHA-512, then RSA key generation | WebCrypto, `node-forge`         |
| Device identity for Points  | ECDSA P-256                                         | WebCrypto, non-extractable keys |
| dApp encrypt and decrypt    | RSA-OAEP, AES as the dApp requests                  | WebCrypto                       |

## Access

One maintainer holds the accounts below. CI's only secret is the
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
