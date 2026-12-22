# External audits

## Kann Audits, December 2026

Kann Audits reviewed Gleam v2.1.0 at commit
`c0c2301872ed27940b8801137e31c3f5659481ea` and published two reports on
2026-12-19.

There was one high finding where a malicious extension
could read an exported keyfile. This was fixed and reviewed.

| Severity | Findings |
| -------- | -------- |
| High     | 1        |
| Medium   | 5        |
| Low      | 19       |
| Info     | 10       |

They also reviewed our fixes before the final report.

### Audit details

**Manual Security Review of critical paths**

- `core/signer`
- `core/vault`
- `runtime/handlers/prepared-check.ts`
- `runtime/dispatch`
- `core/ao/transfer.ts`

**AI Deep Scan**

- all paths in `security/surface.txt`

| Audit reports                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Gleam-security-review-2026-12-19.pdf](Gleam-security-review-2026-12-19.pdf)<br>`70ce6615131c42ff37fdc669f42c60ab917beb7b7c586688695a52d85c5fa89f`   |
| [Gleam-AI-security-scan-2026-12-19.pdf](Gleam-AI-security-scan-2026-12-19.pdf)<br>`314624ef552e236305fd82200eea932f0c9e0dc3ad5fbb2012082b56eca4f76b` |

Official published copies can be found at
[Kann-Audits/Kann-Audits](https://github.com/Kann-Audits/Kann-Audits/tree/main/reports/pdf-format).
