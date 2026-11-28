# Auditing Gleam

A quick overview of Gleam's security.

## Scoping an audit

Get Gleam's auditable surface with the following command. You can also scope it to a line count.

```bash
pnpm audit:scope                         # get the whole security surface
pnpm audit:scope --budget 2000           # critical paths that fit 2,000 lines
pnpm audit:scope --budget 2000 --files   # also list the specific files
```

Counts leave out blank lines, comments and tests.

## Useful info

| What                                        | Where                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Threat model                                | [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)                                                                 |
| By design and known limitations             | [§ By design](docs/THREAT_MODEL.md#by-design), [§ Known limitations](docs/THREAT_MODEL.md#known-limitations) |
| Security surface                            | [security/surface.txt](security/surface.txt)                                                                 |
| Audit order, with the risk each path guards | [security/audit-scope.txt](security/audit-scope.txt)                                                         |
| Severity and scope                          | [SECURITY.md](SECURITY.md#severity)                                                                          |
| Architecture and code rules                 | [CLAUDE.md](CLAUDE.md)                                                                                       |
| Build, checks and releases                  | [docs/SECURITY_PRACTICES.md](docs/SECURITY_PRACTICES.md)                                                     |
| Past audits                                 | [security/audits/](security/audits/)                                                                         |

## Build and test

```bash
pnpm install
pnpm test
pnpm wxt:build      # apps/extension/.output/chrome-mv3
pnpm test:smoke
pnpm mobile:build   # apps/mobile/dist
```

[CLAUDE.md § Build and check](CLAUDE.md#build-and-check) lists every check.

## Report a finding

Use a private advisory, as [SECURITY.md](SECURITY.md#reporting-a-vulnerability)
says. Audit reports follow [security/audits/TEMPLATE.md](security/audits/TEMPLATE.md).
