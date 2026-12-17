import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed.js';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { closeDb, initInMemoryTestDb } from '../db/prisma.js';

describe('Authentication & RBAC Integration (PostgreSQL + Express)', () => {
  const app = createApp();
  let adminToken = '';
  let tmToken = '';
  let amToken = '';
  let empToken = '';

  beforeAll(async () => {
    const prisma = await initInMemoryTestDb();
    await seedDatabase(prisma);

    const login = async (email: string) => {
      const res = await request(app)
        .post('/api/auth/login')
        .send({ email, password: env.SEED_DEFAULT_PASSWORD });
      expect(res.status).toBe(200);
      return res.body.data.accessToken as string;
    };

    adminToken = await login(env.SEED_DEFAULT_ADMIN_EMAIL);
    tmToken = await login('templates@apextech.in');
    amToken = await login('accounts@apextech.in');
    empToken = await login('operator@apextech.in');
  });

  afterAll(async () => {
    await closeDb();
  });

  it('blocks public self-registration and rejects invalid credentials', async () => {
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({ email: 'attacker@evil.com', password: 'Password123!' });
    expect(regRes.status).toBe(403);

    const badLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: env.SEED_DEFAULT_ADMIN_EMAIL, password: 'wrong-password' });
    expect(badLogin.status).toBe(401);

    const unauthMe = await request(app).get('/api/auth/me');
    expect(unauthMe.status).toBe(401);
  });

  it('supports refresh token rotation, logout revocation, and password reset', async () => {
    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/auth/login')
      .send({ email: 'operator@apextech.in', password: env.SEED_DEFAULT_PASSWORD });
    expect(loginRes.status).toBe(200);
    const firstAccess = loginRes.body.data.accessToken as string;

    // Refresh rotates cookie & issues new access token
    const refreshRes = await agent.post('/api/auth/refresh').send({});
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    // Logout revokes session
    const logoutRes = await agent
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${firstAccess}`);
    expect(logoutRes.status).toBe(200);

    // Subsequent refresh fails with 401
    const postLogoutRefresh = await agent.post('/api/auth/refresh').send({});
    expect(postLogoutRefresh.status).toBe(401);

    // Forgot & reset password flow
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'operator@apextech.in' });
    expect(forgotRes.status).toBe(200);
    const devToken = forgotRes.body.data.resetTokenForDev as string;
    expect(devToken).toBeTruthy();

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: devToken, newPassword: 'NewStrongPassword@99' });
    expect(resetRes.status).toBe(200);

    // Login with new password succeeds
    const reLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'operator@apextech.in', password: 'NewStrongPassword@99' });
    expect(reLogin.status).toBe(200);
    empToken = reLogin.body.data.accessToken;
  });

  it('enforces backend RBAC permissions across all 4 roles and strips restricted costPrice', async () => {
    // Employee denied admin, reports, audit, and template builder routes
    expect((await request(app).get('/api/employees').set('Authorization', `Bearer ${empToken}`)).status).toBe(403);
    expect((await request(app).get('/api/roles').set('Authorization', `Bearer ${empToken}`)).status).toBe(403);
    expect((await request(app).get('/api/reports/sales').set('Authorization', `Bearer ${empToken}`)).status).toBe(403);
    expect((await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${empToken}`)).status).toBe(403);

    // Employee sees products WITHOUT restricted costPrice; Accounts Manager sees costPrice
    const empProds = await request(app).get('/api/products').set('Authorization', `Bearer ${empToken}`);
    expect(empProds.status).toBe(200);
    expect(empProds.body.data[0].costPrice).toBeUndefined();

    const amProds = await request(app).get('/api/products').set('Authorization', `Bearer ${amToken}`);
    expect(amProds.status).toBe(200);
    expect(amProds.body.data[0].costPrice).toBeDefined();

    // Template Manager cannot view payments or employees
    expect((await request(app).get('/api/payments').set('Authorization', `Bearer ${tmToken}`)).status).toBe(403);
    expect((await request(app).get('/api/employees').set('Authorization', `Bearer ${tmToken}`)).status).toBe(403);

    // Company Admin can manage employees and view audit logs
    expect((await request(app).get('/api/employees').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
    expect((await request(app).get('/api/audit-logs').set('Authorization', `Bearer ${adminToken}`)).status).toBe(200);
  });

  it('supports self-registration strictly with EMPLOYEE role when PUBLIC_SIGNUP_ENABLED is true and rejects duplicates', async () => {
    const prev = env.PUBLIC_SIGNUP_ENABLED;
    (env as { PUBLIC_SIGNUP_ENABLED: boolean }).PUBLIC_SIGNUP_ENABLED = true;
    try {
      const cfgRes = await request(app).get('/api/auth/config');
      expect(cfgRes.status).toBe(200);
      expect(cfgRes.body.data.publicSignupEnabled).toBe(true);

      const signupRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Self Registered Operator',
          email: 'new.operator@example.com',
          password: 'NewUser@1234',
          roleCode: 'COMPANY_ADMIN', // Must be ignored by backend
        });
      expect(signupRes.status).toBe(201);
      expect(signupRes.body.data.accessToken).toBeTruthy();
      expect(signupRes.body.data.user.roleCode).toBe('EMPLOYEE');

      // Duplicate email must fail cleanly with 409
      const dupRes = await request(app)
        .post('/api/auth/register')
        .send({
          name: 'Duplicate User',
          email: 'new.operator@example.com',
          password: 'NewUser@1234',
        });
      expect(dupRes.status).toBe(409);

      // Registered user cannot access admin-only endpoints
      const adminCheck = await request(app)
        .get('/api/employees')
        .set('Authorization', `Bearer ${signupRes.body.data.accessToken}`);
      expect(adminCheck.status).toBe(403);
    } finally {
      (env as { PUBLIC_SIGNUP_ENABLED: boolean }).PUBLIC_SIGNUP_ENABLED = prev;
    }
  });
});
