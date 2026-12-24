# Threat model (Phases 0–6 and reports)

| Threat                                  | Mitigation                                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Cross-tenant data access (IDOR)         | Membership resolved from DB per request; every query filtered by `tenant_id`; composite FKs; 404 for foreign ids; e2e tests    |
| Privilege escalation                    | Permission checks per route; members can only grant permissions they hold; last owner cannot be removed; no self role change   |
| Credential stuffing / brute force       | Redis rate limits, stricter on auth; lockout; Argon2id; timing equalization                                                    |
| Session/token theft                     | 15-min access tokens; httpOnly SameSite=Strict refresh cookie; rotation + reuse detection; server-side session revocation      |
| CSRF                                    | Refresh cookie is SameSite=Strict and path-scoped; all other calls use bearer tokens                                           |
| XSS                                     | React escaping; JSON-LD escapes `<`; security headers (helmet, Next headers)                                                   |
| Stock corruption / overselling          | Single ledger write path, row locks in sorted order, DB CHECK constraints, append-only movements, idempotency keys             |
| Duplicate side effects                  | Outbox with idempotent jobIds; NotificationLog; idempotency keys                                                               |
| Customer data across stores or shoppers | Tenant from the validated host, sessions bound to it; queries filter by tenant and customer; 404 for foreign ids; e2e tests    |
| Order number guessing                   | Tracking needs the delivery phone number, returns only the status, one 404 for every miss, strict rate limit                   |
| Price tampering at checkout             | The client sends no prices; the server prices the stored cart and only compares `expectedTotal`                                |
| Stock hoarding through fake orders      | Online ordering is opt-in, needs an account and is rate limited. Orders are not verified, so staff must cancel suspicious ones |
| Host header abuse on storefront         | Host must match `<slug>.<root domain>` or a DNS-verified domain                                                                |
| Forged or repeated payment messages     | Signature check, then the result is asked from the provider; applied once under the order lock; unique keys; e2e tests         |
| Refunding twice or too much             | Saved before it is requested, counted while pending, never repeated automatically; `orders.refund`; audit log                  |
| Theft of merchant or courier keys       | AES-256-GCM, bound to the tenant; never returned by the API or logged                                                          |
| Booking a parcel twice                  | Saved before it is booked, one open parcel per order, never booked again automatically                                         |
| Restocking goods that never came back   | Only on inspection by staff with `orders.manage`; never more than was ordered; audit log                                       |
| Formulas in downloaded reports          | Text that starts like a formula is disarmed in CSV files, because customers choose their own names                             |
| Secrets leakage                         | Zod-validated env, production refuses placeholder secrets, logs redact auth headers/cookies/passwords                          |
| Audit tampering                         | `audit_logs` append-only trigger                                                                                               |
