# Error codes

Defined in `packages/contracts/src/api.ts` (`ERROR_CODES`).

| Code                       | HTTP      | Meaning                                                               |
| -------------------------- | --------- | --------------------------------------------------------------------- |
| VALIDATION_ERROR           | 400       | Body/query failed validation; `details[]` lists fields                |
| BAD_REQUEST                | 400       | Semantically invalid request                                          |
| UNAUTHENTICATED            | 401       | Missing/invalid/expired access token or revoked session               |
| INVALID_CREDENTIALS        | 401       | Wrong email or password                                               |
| TOKEN_INVALID              | 400 / 401 | Verification, reset, invitation or refresh token invalid or expired   |
| TOKEN_REUSED               | 401       | A rotated refresh token was presented again; the session is revoked   |
| FORBIDDEN                  | 403       | Missing permission or branch access                                   |
| TENANT_REQUIRED            | 400       | `x-tenant-id` missing on a tenant-scoped route                        |
| TENANT_ACCESS_DENIED       | 403       | No active membership in that tenant                                   |
| BRANCH_ACCESS_DENIED       | 403       | Role is limited to other branches                                     |
| SUBSCRIPTION_INACTIVE      | 402       | The subscription has ended; the business can only be viewed           |
| PLAN_LIMIT_REACHED         | 403       | The plan allows no more; `details` contain `limit`, `allowed`, `used` |
| NOT_FOUND                  | 404       | Resource does not exist in this tenant                                |
| CONFLICT                   | 409       | Unique constraint / state conflict                                    |
| INVALID_STATE_TRANSITION   | 409       | e.g. receiving a cancelled transfer                                   |
| INSUFFICIENT_STOCK         | 409       | Not enough available quantity; `details` contain available amounts    |
| STORE_NOT_ACCEPTING_ORDERS | 409       | The online store is not set up or is closed for orders                |
| PAYMENT_UNAVAILABLE        | 409 / 503 | Online payment is off, not set up, or the provider does not answer    |
| IDEMPOTENCY_KEY_REQUIRED   | 400       | Missing `Idempotency-Key`                                             |
| IDEMPOTENCY_KEY_REUSED     | 422       | Same key, different request                                           |
| IDEMPOTENCY_IN_PROGRESS    | 409       | Same key still being processed                                        |
| ACCOUNT_LOCKED             | 423       | Too many failed logins                                                |
| RATE_LIMITED               | 429       | Throttled                                                             |
| PAYLOAD_TOO_LARGE          | 413       | Body over 1 MB                                                        |
| INTERNAL_ERROR             | 500       | Unexpected; details are logged, never returned                        |

The constants file is the source of truth; update this table when adding a code.
