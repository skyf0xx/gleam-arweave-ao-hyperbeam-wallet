# Auditing Gleam

Gleam is a wallet for Arweave and AO. It ships as a Chrome extension and
as an iOS and Android app. It keeps keys in an encrypted vault and signs
transactions for the user and for dApps. Every dApp request opens an
approval that shows what will be signed.

This page lists what an auditor, or an auditor's agent, reads first.

## Start here

| What | Where |
| --- | --- |
| What Gleam defends against, and who attacks it | [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md) |
| Behaviour that is by design, and known limitations | [THREAT_MODEL.md § By design](docs/THREAT_MODEL.md#by-design) and [§ Known limitations](docs/THREAT_MODEL.md#known-limitations) |
| The security surface: every file where a bug can leak a key, sign the wrong thing or let a page past the wallet, in five tiers | [security/surface.txt](security/surface.txt) |
| The order to audit the surface in, with the risk each path guards | [security/audit-scope.txt](security/audit-scope.txt) |
| How findings are rated, and what is in scope | [SECURITY.md § Severity](SECURITY.md#severity) and [§ Scope](SECURITY.md#scope) |
| How the code is laid out, and the rules it follows | [CLAUDE.md](CLAUDE.md) |
| How Gleam is built, checked and released | [docs/SECURITY_PRACTICES.md](docs/SECURITY_PRACTICES.md) |
| Past audits, one per release | [security/audits/](security/audits/) |

## Pick a scope

`pnpm audit:scope` lists the surface in audit order, with code lines per
path and a running total. Lines count code only: blank lines and comments
are left out. Tests are left out too.

```bash
pnpm audit:scope                         # the whole surface
pnpm audit:scope --budget 2000           # the paths that fit 2,000 lines
pnpm audit:scope --budget 2000 --files   # the same, with every file listed
```

The list starts with the paths in `security/audit-scope.txt`, the most
important first. The rest of the surface follows by tier.

## Build and test

```bash
pnpm install
pnpm test                 # unit and property tests
pnpm wxt:build            # the extension, in apps/extension/.output/chrome-mv3
pnpm test:smoke           # loads the built extension in Chromium
pnpm mobile:build         # the app's web bundle, in apps/mobile/dist
```

Tests sit next to the file they test (`foo.ts` → `foo.*.test.ts`).
[CLAUDE.md § Build and check](CLAUDE.md#build-and-check) lists every
check CI runs.

## Report a finding

Report through a private advisory, as
[SECURITY.md § Reporting a vulnerability](SECURITY.md#reporting-a-vulnerability)
says. An audit report for a release follows
[security/audits/TEMPLATE.md](security/audits/TEMPLATE.md).
