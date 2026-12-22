# Threat model (Phases 0–2)

| Threat                            | Mitigation                                                                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Cross-tenant data access (IDOR)   | Membership resolved from DB per request; every query filtered by `tenant_id`; composite FKs; 404 for foreign ids; e2e tests  |
| Privilege escalation              | Permission checks per route; members can only grant permissions they hold; last owner cannot be removed; no self role change |
| Credential stuffing / brute force | Redis rate limits, stricter on auth; lockout; Argon2id; timing equalization                                                  |
| Session/token theft               | 15-min access tokens; httpOnly SameSite=Strict refresh cookie; rotation + reuse detection; server-side session revocation    |
| CSRF                              | Refresh cookie is SameSite=Strict and path-scoped; all other calls use bearer tokens                                         |
| XSS                               | React escaping; JSON-LD escapes `<`; security headers (helmet, Next headers)                                                 |
| Stock corruption / overselling    | Single ledger write path, row locks in sorted order, DB CHECK constraints, append-only movements, idempotency keys           |
| Duplicate side effects            | Outbox with idempotent jobIds; NotificationLog; idempotency keys                                                             |
| Host header abuse on storefront   | Host must match `<slug>.<root domain>` or a DNS-verified domain                                                              |
| Secrets leakage                   | Zod-validated env, production refuses placeholder secrets, logs redact auth headers/cookies/passwords                        |
| Audit tampering                   | `audit_logs` append-only trigger                                                                                             |
