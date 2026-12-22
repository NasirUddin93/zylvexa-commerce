# 0005: Authentication tokens

**Decision**: 15-minute JWT access tokens kept in memory by the admin app, plus rotating opaque
refresh tokens in an httpOnly SameSite=Strict cookie, with server-side sessions checked on every
request. **Consequences**: immediate revocation, XSS cannot read the refresh token, one extra DB
lookup per request (indexed, cacheable later).
