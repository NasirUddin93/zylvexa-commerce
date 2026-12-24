# Threat model

| Threat                                     | Mitigation                                                                                                                                                                    |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-tenant data access (IDOR)            | Membership resolved from DB per request; every query filtered by `tenant_id`; composite FKs; 404 for foreign ids; e2e tests                                                   |
| Privilege escalation                       | Permission checks per route; members can only grant permissions and branches they hold; the last owner cannot be removed, also not by two owners at once; no self role change |
| Credential stuffing / brute force          | Redis rate limits, stricter on auth; lockout that counts simultaneous guesses; Argon2id; timing equalization                                                                  |
| Session/token theft                        | 15-min access tokens; httpOnly SameSite=Strict refresh cookie whose token is never in a response body; rotation + reuse detection; server-side session revocation             |
| CSRF                                       | Refresh cookie is SameSite=Strict and path-scoped; all other calls use bearer tokens                                                                                          |
| XSS                                        | React escaping; JSON-LD escapes `<`; Content-Security-Policy with a nonce per page, so injected scripts do not run; security headers (helmet, Next headers)                   |
| Stock corruption / overselling             | Single ledger write path, row locks in sorted order, DB CHECK constraints, append-only movements, idempotency keys                                                            |
| Duplicate side effects                     | Outbox with idempotent jobIds; NotificationLog; idempotency keys                                                                                                              |
| Customer data across stores or shoppers    | Tenant from the validated host, sessions bound to it; queries filter by tenant and customer; 404 for foreign ids; e2e tests                                                   |
| Order number guessing                      | Tracking needs the delivery phone number, returns only the status, one 404 for every miss, strict rate limit                                                                  |
| Price tampering at checkout                | The client sends no prices; the server prices the stored cart and only compares `expectedTotal`                                                                               |
| Stock hoarding through fake orders         | Online ordering is opt-in, needs an account and is rate limited. Orders are not verified, so staff must cancel suspicious ones                                                |
| Host header abuse on storefront            | Host must match `<slug>.<root domain>` or a DNS-verified domain; a claim that is not verified blocks nobody                                                                   |
| Forged or repeated payment messages        | Signature check, then the result is asked from the provider; applied once under the order lock; unique keys; e2e tests                                                        |
| Refunding twice or too much                | Saved before it is requested, counted while pending, never repeated automatically; `orders.refund`; audit log                                                                 |
| Theft of merchant or courier keys          | AES-256-GCM, bound to the tenant; never returned by the API or logged                                                                                                         |
| Booking a parcel twice                     | Saved before it is booked, one open parcel per order, never booked again automatically                                                                                        |
| Restocking goods that never came back      | Only on inspection by staff with `orders.manage`; never more than was ordered; audit log                                                                                      |
| Formulas in downloaded reports             | Text that starts like a formula is disarmed in CSV files, because customers choose their own names                                                                            |
| Secrets leakage                            | Zod-validated env, production refuses placeholder secrets and insecure cookies, logs redact auth headers/cookies/passwords, backups readable by one user only                 |
| Audit tampering                            | `audit_logs` append-only trigger                                                                                                                                              |
| Phishing through our own links             | `next=` after sign-in only leads to a path of the same site; web pages cannot be framed                                                                                       |
| Flooding someone with our emails           | Per address and hour at most 5 links of a kind; invitations limited per sender and per address; strict rate limits                                                            |
| Staff learning cost prices                 | Left out for members who only sell; never on receipts, orders or the storefront                                                                                               |
| Returning POS goods for more than was paid | `pos.refund`; computed from the sale under its lock; cash limited to what is in the drawer; audit log                                                                         |
| Using the platform without paying          | Limits and the read-only state are enforced in the API, in the transaction that adds something; plan and price come from the server                                           |
| Known holes in packages                    | CI fails on high and critical ones in production packages                                                                                                                     |

## Accepted for now

- Registration tells whether an email has an account, and a locked account is reported as locked. Both help real
  users; rate limits make collecting addresses slow.
- Anyone can lock an account for 15 minutes with wrong passwords. A password reset unlocks it at once.
- A user can start a trial for each new business.
- `cron-parser` in BullMQ 5 has a moderate advisory (GHSA-r9w7-75q6-r884): a hostile schedule can use up memory.
  Our jobs use fixed intervals and no cron expressions. BullMQ 6 has the fix.
- TLS, HSTS on the storefront and the penetration test by someone else are still to do before going live.
