const { app, request, setup, teardown, createUser } = require('./helpers');

beforeAll(setup);
afterAll(teardown);

describe('authentication', () => {
  test('register returns token, user without password, and default preferences', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Ada', email: 'ada@test.dev', password: 'Secret123' });
    expect(res.status).toBe(201);
    expect(res.body.data.token).toBeTruthy();
    expect(res.body.data.user.password).toBeUndefined();
    expect(res.body.data.preferences.dietType).toBe('omnivore');
  });

  test('duplicate email is rejected', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Ada', email: 'ada@test.dev', password: 'Secret123' });
    expect(res.status).toBe(409);
  });

  test('weak password is rejected with validation details', async () => {
    const res = await request(app).post('/api/auth/register').send({ name: 'Bob', email: 'bob@test.dev', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('login succeeds with correct credentials and fails generically otherwise', async () => {
    const ok = await request(app).post('/api/auth/login').send({ email: 'ada@test.dev', password: 'Secret123' });
    expect(ok.status).toBe(200);
    const bad = await request(app).post('/api/auth/login').send({ email: 'ada@test.dev', password: 'Wrong1234' });
    const unknown = await request(app).post('/api/auth/login').send({ email: 'nobody@test.dev', password: 'Wrong1234' });
    expect(bad.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(bad.body.error.message).toBe(unknown.body.error.message);
  });

  test('protected routes require a valid token', async () => {
    expect((await request(app).get('/api/dashboard')).status).toBe(401);
    expect((await request(app).get('/api/inventory').set('Authorization', 'Bearer not-a-jwt')).status).toBe(401);
    const { api } = await createUser();
    expect((await api('get', '/api/auth/me')).status).toBe(200);
  });

  test('NoSQL operator injection in login is rejected', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  test('forgot / reset password flow (development fallback link) invalidates old tokens', async () => {
    const u = await createUser();
    const forgot = await request(app).post('/api/auth/forgot-password').send({ email: u.email });
    expect(forgot.status).toBe(200);
    const link = forgot.body.data.devResetLink;
    expect(link).toContain('/reset-password?token=');
    const token = new URL(link).searchParams.get('token');
    const reset = await request(app).post('/api/auth/reset-password').send({ token, password: 'NewPassw0rd' });
    expect(reset.status).toBe(200);
    // old JWT no longer valid
    expect((await u.api('get', '/api/auth/me')).status).toBe(401);
    // reset token is single-use
    expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'Another123' })).status).toBe(400);
    expect((await request(app).post('/api/auth/login').send({ email: u.email, password: 'NewPassw0rd' })).status).toBe(200);
  });

  test('forgot password does not reveal whether the email exists', async () => {
    const res = await request(app).post('/api/auth/forgot-password').send({ email: 'ghost@test.dev' });
    expect(res.status).toBe(200);
    expect(res.body.data.devResetLink).toBeUndefined();
  });
});
