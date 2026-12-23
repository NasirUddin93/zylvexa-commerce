# 0007: Customer sessions

**Decision**: storefront customers get one opaque 256-bit token per device. Only its SHA-256 hash is
stored, in `customer_sessions`, and it is looked up with the tenant of the storefront host on every
request. It expires after `REFRESH_TOKEN_TTL_DAYS`. Staff keep the JWT and rotating refresh token of
ADR 0005. **Why**: a session is checked in the database on every request anyway, so a JWT would save
nothing. The token stays on the storefront server in an httpOnly cookie, and server-rendered pages
cannot reliably store a rotated token. **Consequences**: sign-out, password change and disabling a
customer take effect at once; a token works at one store only; there is no reuse detection, so a stolen
token works until it expires or the customer changes the password.
