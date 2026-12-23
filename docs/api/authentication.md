# Authentication

| Endpoint                                               | Purpose                                               |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `POST /auth/register`                                  | Create account; sends a verification email            |
| `POST /auth/login`                                     | Returns `accessToken` + sets refresh cookie           |
| `POST /auth/refresh`                                   | Rotates the refresh token, returns a new access token |
| `POST /auth/logout`, `/auth/logout-all`                | Revoke current / all sessions                         |
| `GET /auth/me`                                         | User + memberships (tenants, roles, permissions)      |
| `GET /auth/sessions`, `DELETE /auth/sessions/:id`      | Device/session management                             |
| `POST /auth/forgot-password`, `/auth/reset-password`   | Password reset (always 200, no user enumeration)      |
| `POST /auth/change-password`                           | Revokes other sessions                                |
| `POST /auth/verify-email`, `/auth/resend-verification` | Email verification                                    |

Customers of a storefront have separate accounts and tokens: see
[online orders](../architecture/online-orders.md).

## Tokens

- **Access token**: JWT HS256, 15 minutes, `iss=zylvexa-api`, `aud=zylvexa`, claims `sub` and `sid`.
  Every request also checks that the session is still active, so logout takes effect immediately.
- **Refresh token**: opaque 256-bit random value, stored only as SHA-256. Browser clients get it in
  the `zyl_rt` cookie (`httpOnly`, `SameSite=Strict`, `Secure` in production, path `/api/v1/auth`).
  Native/POS clients send `x-client-type: native` to receive it in the body instead.
- **Rotation + reuse detection**: each refresh issues a new token; presenting an already-rotated
  token revokes the whole session (token theft signal).

## Passwords and lockout

Argon2id (19 MiB, t=2, p=1), rehash on login when parameters change. After
`AUTH_MAX_FAILED_LOGINS` (5) failures the account is locked for `AUTH_LOCKOUT_MINUTES` (15):
`423 ACCOUNT_LOCKED`. Unknown emails take the same time as wrong passwords. Auth routes have a
stricter rate limit (`AUTH_THROTTLE_LIMIT`).

## Email tokens

Verification, reset and invitation tokens are random, single-use, hashed at rest, and expire
(24 h / 1 h / 7 days). The raw token is generated inside the worker at send time, so it never
appears in the outbox table or Redis.
