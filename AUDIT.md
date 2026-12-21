# Auditing Gleam



## Scoping an audit

A review that follows the external audit covers the files in
[changes-since-external-audit.md](security/audits/changes-since-external-audit.md):
every surface file changed since Kann Audits reviewed `c0c2301`.

Scope an audit to the whole security surface or a prioritized line count:

```bash
# get the whole security surface
pnpm audit:scope
# critical paths that fit 2,000 lines
pnpm audit:scope --budget 2000
# also list the specific files
pnpm audit:scope --budget 2000 --files
```

**Note:** Counts leave out blank lines, comments and tests.

## References

| What                                        | Where                                                                                                        |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Threat model                                | [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)                                                                 |
| By design and known limitations             | [§ By design](docs/threat-model/by-design.md), [§ Known limitations](docs/threat-model/known-limitations.md) |
| Security surface                            | [security/surface.txt](security/surface.txt)                                                                 |
| Audit order, with the risk each path guards | [security/audit-scope.txt](security/audit-scope.txt)                                                         |
| Severity and scope                          | [SECURITY.md](SECURITY.md#severity)                                                                          |
| Architecture and code rules                 | [CLAUDE.md](CLAUDE.md)                                                                                       |
| Build, checks and releases                  | [docs/SECURITY_PRACTICES.md](docs/SECURITY_PRACTICES.md)                                                     |
| Past audits                                 | [security/audits/](security/audits/)                                                                         |
| External audit (Kann Audits, v2.1.0)        | [security/audits/external/](security/audits/external/README.md)                                              |
| Surface files changed since that audit      | [changes-since-external-audit.md](security/audits/changes-since-external-audit.md)                           |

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

Report findings through [SECURITY.md](SECURITY.md#reporting-a-vulnerability).
[security/audits/TEMPLATE.md](security/audits/TEMPLATE.md) has a template.
