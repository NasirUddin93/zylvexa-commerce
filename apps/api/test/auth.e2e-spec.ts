import { UserTokensService } from '../src/modules/auth/user-tokens.service';
import { auth, createTestApp, PASSWORD, register, type TestContext, uniqueEmail } from './utils';

describe('Authentication (e2e)', () => {
  let t: TestContext;
  beforeAll(async () => (t = await createTestApp()));
  afterAll(() => t.app.close());

  it('registers a user and returns the standard envelope', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/register')
      .send({ email: uniqueEmail('Env').toUpperCase(), password: PASSWORD, name: 'Env' })
      .expect(201);
    expect(res.body).toMatchObject({ success: true, message: 'Account created', meta: null });
    expect(res.body.data.user.email).toBe(res.body.data.user.email.toLowerCase());
    // Browsers get the refresh token only as an httpOnly cookie.
    expect(res.body.data.refreshToken).toBeUndefined();
    expect(String(res.headers['set-cookie'])).toMatch(/zyl_rt=.*HttpOnly.*SameSite=Strict/i);
  });

  it('returns VALIDATION_ERROR details for bad input', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/register')
      .send({ email: 'nope', password: 'short', extra: 1 })
      .expect(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('rejects duplicate accounts', async () => {
    const s = await register(t, 'dup');
    const res = await t
      .http()
      .post('/api/v1/auth/register')
      .send({ email: s.email, password: PASSWORD, name: 'Dup user' })
      .expect(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('requires authentication on protected routes', async () => {
    const res = await t.http().get('/api/v1/auth/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('logs in, and locks the account after repeated failures', async () => {
    const s = await register(t, 'lock');
    await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: s.email, password: PASSWORD })
      .expect(200);
    for (let i = 0; i < 5; i++) {
      const bad = await t
        .http()
        .post('/api/v1/auth/login')
        .send({ email: s.email, password: 'Wrong-password-1' })
        .expect(401);
      expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    }
    const locked = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: s.email, password: PASSWORD })
      .expect(423);
    expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('gives the same error for unknown emails and wrong passwords', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: uniqueEmail('ghost'), password: PASSWORD })
      .expect(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rotates refresh tokens and revokes the session when an old token is reused', async () => {
    const s = await register(t, 'rotate');
    const first = await t
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: s.refreshToken })
      .set('x-client-type', 'native')
      .expect(200);
    const rotated: string = first.body.data.refreshToken;
    expect(rotated).not.toBe(s.refreshToken);

    // Replaying the consumed token = theft signal → whole session revoked.
    const reuse = await t
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: s.refreshToken })
      .expect(401);
    expect(reuse.body.error.code).toBe('TOKEN_REUSED');
    await t.http().post('/api/v1/auth/refresh').send({ refreshToken: rotated }).expect(401);
    await t
      .http()
      .get('/api/v1/auth/me')
      .set(auth({ ...s, token: first.body.data.accessToken }))
      .expect(401);
  });

  it('accepts the refresh token from the httpOnly cookie', async () => {
    const login = await t
      .http()
      .post('/api/v1/auth/register')
      .send({ email: uniqueEmail('cookie'), password: PASSWORD, name: 'Cookie' })
      .expect(201);
    const cookie = String(login.headers['set-cookie']).split(';')[0];
    await t.http().post('/api/v1/auth/refresh').set('cookie', cookie).send({}).expect(200);
  });

  it('logout revokes the access token immediately', async () => {
    const s = await register(t, 'logout');
    await t.http().get('/api/v1/auth/me').set(auth(s)).expect(200);
    await t.http().post('/api/v1/auth/logout').set(auth(s)).expect(200);
    await t.http().get('/api/v1/auth/me').set(auth(s)).expect(401);
  });

  it('supports multiple devices and revoking one session', async () => {
    const s = await register(t, 'devices');
    const other = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: s.email, password: PASSWORD })
      .expect(200);
    const sessions = await t.http().get('/api/v1/auth/sessions').set(auth(s)).expect(200);
    expect(sessions.body.data).toHaveLength(2);
    const otherSession = sessions.body.data.find((x: { current: boolean }) => !x.current);
    await t.http().delete(`/api/v1/auth/sessions/${otherSession.id}`).set(auth(s)).expect(200);
    await t
      .http()
      .get('/api/v1/auth/me')
      .set({ authorization: `Bearer ${other.body.data.accessToken}` })
      .expect(401);
    await t.http().get('/api/v1/auth/me').set(auth(s)).expect(200);
  });

  it('resets a password with a single-use token and signs out every session', async () => {
    const s = await register(t, 'reset');
    await t.http().post('/api/v1/auth/forgot-password').send({ email: s.email }).expect(202);
    await t
      .http()
      .post('/api/v1/auth/forgot-password')
      .send({ email: uniqueEmail('nobody') })
      .expect(202);

    // The worker issues the token when it sends the email; issue one directly here.
    const token = await t.app.get(UserTokensService).issue(s.userId, 'PASSWORD_RESET');
    await t
      .http()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'Brand-new-pass-9' })
      .expect(200);
    await t
      .http()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'Another-pass-99' })
      .expect(400);
    await t.http().get('/api/v1/auth/me').set(auth(s)).expect(401);
    await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: s.email, password: 'Brand-new-pass-9' })
      .expect(200);
  });

  it('verifies email addresses', async () => {
    const s = await register(t, 'verify');
    const token = await t.app.get(UserTokensService).issue(s.userId, 'EMAIL_VERIFICATION');
    await t.http().post('/api/v1/auth/verify-email').send({ token }).expect(200);
    const me = await t.http().get('/api/v1/auth/me').set(auth(s)).expect(200);
    expect(me.body.data.user.emailVerified).toBe(true);
  });

  it('records an outbox event for the verification email', async () => {
    const s = await register(t, 'outbox');
    const events = await t.prisma.outboxEvent.findMany({ where: { type: 'user.registered' } });
    expect(events.some((e) => (e.payload as { userId: string }).userId === s.userId)).toBe(true);
    // Outbox payloads never carry raw tokens.
    expect(JSON.stringify(events.map((e) => e.payload))).not.toMatch(/token/i);
  });
});
