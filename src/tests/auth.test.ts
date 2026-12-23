import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RefreshToken } from '../models/RefreshToken';
import { clearTestDb, registerTestUser, setupTestDb, teardownTestDb, app } from './setup';

describe('Authentication, Sessions & Refresh Token Rotation', () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('registers a user, seeds default categories, and rejects duplicate emails', async () => {
    const res = await registerTestUser('Aarav Sharma', 'aarav@example.com');
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeTruthy();
    expect(res.body.data.user.email).toBe('aarav@example.com');
    expect(res.body.data.user.passwordHash).toBeUndefined();

    // Default categories seeded
    const catRes = await request(app)
      .get('/api/v1/categories')
      .set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(catRes.status).toBe(200);
    expect(catRes.body.data.categories.length).toBeGreaterThanOrEqual(16);

    // Duplicate email rejected
    const dupRes = await registerTestUser('Aarav Two', 'aarav@example.com');
    expect(dupRes.status).toBe(409);
  });

  it('logs in valid user and rejects invalid password', async () => {
    await registerTestUser('Aarav Sharma', 'aarav@example.com', 'Secret123');

    const badRes = await request(app).post('/api/v1/auth/login').send({
      email: 'aarav@example.com',
      password: 'WrongPassword123',
    });
    expect(badRes.status).toBe(401);

    const goodRes = await request(app).post('/api/v1/auth/login').send({
      email: 'aarav@example.com',
      password: 'Secret123',
      rememberMe: true,
    });
    expect(goodRes.status).toBe(200);
    expect(goodRes.body.data.accessToken).toBeTruthy();
    expect(goodRes.headers['set-cookie']).toBeDefined();
  });

  it('rejects unauthenticated requests to protected routes', async () => {
    const res = await request(app).get('/api/v1/transactions');
    expect(res.status).toBe(401);

    const meRes = await request(app).get('/api/v1/users/me');
    expect(meRes.status).toBe(401);
  });

  it('rotates refresh tokens and revokes token family on reuse', async () => {
    const agent = request.agent(app);
    const regRes = await agent.post('/api/v1/auth/register').send({
      fullName: 'Priya Nair',
      email: 'priya@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    expect(regRes.status).toBe(201);

    const firstCookies = regRes.headers['set-cookie'] as unknown as string[];
    const firstCsrf = regRes.body.data.csrfToken as string;

    // Missing CSRF header should be rejected when cookie is present
    const noCsrfRes = await agent.post('/api/v1/auth/refresh');
    expect(noCsrfRes.status).toBe(403);

    // Valid refresh rotation succeeds
    const refreshRes = await agent
      .post('/api/v1/auth/refresh')
      .set('X-CSRF-Token', firstCsrf);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();
    const secondCsrf = refreshRes.body.data.csrfToken as string;
    expect(secondCsrf).not.toBe(firstCsrf);

    // Replaying the old first cookie triggers reuse detection and revokes family
    const replayRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', firstCookies)
      .set('X-CSRF-Token', firstCsrf);
    expect(replayRes.status).toBe(401);

    // Now even the rotated second token in that family is revoked
    const afterReuseRes = await agent
      .post('/api/v1/auth/refresh')
      .set('X-CSRF-Token', secondCsrf);
    expect(afterReuseRes.status).toBe(401);
  });

  it('rejects expired refresh sessions and supports password reset', async () => {
    const agent = request.agent(app);
    const regRes = await agent.post('/api/v1/auth/register').send({
      fullName: 'Kiran Rao',
      email: 'kiran@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });

    await RefreshToken.updateMany(
      { userId: regRes.body.data.user.id },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } }
    );

    const expiredRes = await agent
      .post('/api/v1/auth/refresh')
      .set('X-CSRF-Token', regRes.body.data.csrfToken);
    expect(expiredRes.status).toBe(401);

    // Forgot & reset password
    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email: 'kiran@example.com' });
    expect(forgotRes.status).toBe(200);
    const resetToken = forgotRes.body.data.resetTokenPreview;

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: resetToken,
      password: 'NewPassword456',
      confirmPassword: 'NewPassword456',
    });
    expect(resetRes.status).toBe(200);

    const loginNewRes = await request(app).post('/api/v1/auth/login').send({
      email: 'kiran@example.com',
      password: 'NewPassword456',
    });
    expect(loginNewRes.status).toBe(200);
  });
});
