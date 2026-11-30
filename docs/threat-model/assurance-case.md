# Assurance case

| Weakness | Countered by |
| --- | --- |
| CWE-20 input validation | zod schemas and storage type guards |
| CWE-79 XSS | React, `UntrustedText`, the extension CSP |
| CWE-346 origin spoofing | Browser-provided top-frame origin |
| CWE-312 cleartext keys | AES-256-GCM under Argon2id |
| CWE-362 race conditions | `updateStored` |
| CWE-1333 ReDoS | `trimTrailingSlashes`, CodeQL |
| CWE-1395 vulnerable dependencies | Dependabot, osv-scanner |
