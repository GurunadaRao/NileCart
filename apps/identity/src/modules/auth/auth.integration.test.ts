import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { buildApp } from '../../app.js';
import type { FastifyInstance } from 'fastify';
import { __clearMem } from '../../lib/db.js';

let app: FastifyInstance;

beforeAll(async () => {
  __clearMem();
  app = await buildApp();
  await app.ready();
});

afterAll(async () => {
  await app.close();
});

describe('Auth API', () => {
  const email = `test-${Date.now()}@example.com`;
  const password = 'StrongPass123!';
  let accessToken = '';

  it('register 201', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email, password },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().user.email).toBe(email);
  });

  it('register duplicate 409', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email, password },
    });
    expect(res.statusCode).toBe(409);
  });

  it('register validation 400', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: { email: 'bad', password: 'short' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('login 200', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.accessToken).toBeDefined();
    expect(body.user.email).toBe(email);
    accessToken = body.accessToken;
    expect(res.cookies.some((c: any) => c.name === 'refresh_token')).toBe(true);
  });

  it('login wrong pwd 401', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, password: 'wrong' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('me 200', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe(email);
  });

  it('me no token 401', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(res.statusCode).toBe(401);
  });

  it('jwks 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/.well-known/jwks.json' });
    expect(res.statusCode).toBe(200);
    expect(res.json().keys[0].alg).toBe('RS256');
  });

  it('logout 204', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(res.statusCode).toBe(204);
  });

  it('me after logout 401', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(res.statusCode).toBe(401);
  });

  it('password-reset 200', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/password-reset/confirm',
      payload: { email },
    });
    expect(res.statusCode).toBe(200);
  });

  it('health live 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/health/live' });
    expect(res.statusCode).toBe(200);
  });

  it('health ready 200', async () => {
    const res = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(res.statusCode).toBe(200);
  });
});
