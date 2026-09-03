import type { FastifyInstance } from 'fastify';
import { registerSchema, loginSchema } from './auth.schema.js';
import * as service from './auth.service.js';
import { getJwks } from '../../lib/jwt.js';
import { findUserByEmail } from '../../lib/db.js';
import { config } from '../../config.js';

export async function authRoutes(app: FastifyInstance) {
  // Register
  app.post('/api/auth/register', async (req, reply) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Validation failed', issues: parsed.error.issues });
    try {
      const user = await service.register(parsed.data.email, parsed.data.password, parsed.data.role);
      return reply.status(201).send({ user });
    } catch (e: any) {
      return reply.status(e.statusCode || 500).send({ error: e.message });
    }
  });

  // Login
  app.post('/api/auth/login', async (req, reply) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: 'Validation failed', issues: parsed.error.issues });
    try {
      const result = await service.login(parsed.data.email, parsed.data.password);
      reply.setCookie('refresh_token', result.refreshToken, {
        httpOnly: true,
        secure: config.isProd,
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: 30 * 24 * 60 * 60,
      });
      return reply.send({
        accessToken: result.accessToken,
        expiresIn: 900,
        user: result.user,
      });
    } catch (e: any) {
      return reply.status(e.statusCode || 500).send({ error: e.message });
    }
  });

  // Refresh
  app.post('/api/auth/refresh', async (req, reply) => {
    const raw = (req.cookies as any)?.refresh_token || (req.body as any)?.refreshToken;
    if (!raw) return reply.status(401).send({ error: 'Missing refresh token' });
    try {
      const result = await service.refresh(raw);
      reply.setCookie('refresh_token', result.refreshToken, {
        httpOnly: true,
        secure: config.isProd,
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: 30 * 24 * 60 * 60,
      });
      return reply.send({ accessToken: result.accessToken, expiresIn: 900, user: result.user });
    } catch (e: any) {
      reply.clearCookie('refresh_token', { path: '/api/auth' });
      return reply.status(e.statusCode || 500).send({ error: e.message });
    }
  });

  // Logout
  app.post('/api/auth/logout', async (req, reply) => {
    const auth = req.headers.authorization;
    let jti: string | undefined, exp: number | undefined;
    if (auth?.startsWith('Bearer ')) {
      try {
        const payload: any = await service.verify(auth.slice(7));
        jti = payload.payload.jti;
        exp = payload.payload.exp;
      } catch {}
    }
    const raw = (req.cookies as any)?.refresh_token;
    await service.logout(jti || '', exp || 0, raw);
    reply.clearCookie('refresh_token', { path: '/api/auth' });
    return reply.status(204).send();
  });

  // Me
  app.get('/api/auth/me', async (req, reply) => {
    const auth = req.headers.authorization;
    if (!auth?.startsWith('Bearer ')) return reply.status(401).send({ error: 'Missing token' });
    try {
      const { user, payload } = await service.verify(auth.slice(7));
      return reply.send({ user: { id: user.id, email: user.email, role: user.role }, token: { jti: payload.jti, exp: payload.exp } });
    } catch (e: any) {
      return reply.status(e.statusCode || 401).send({ error: e.message });
    }
  });

  // Verify (gateway internal)
  app.post('/api/auth/verify', async (req, reply) => {
    const token = (req.body as any)?.token || req.headers.authorization?.replace('Bearer ', '');
    if (!token) return reply.status(400).send({ error: 'Missing token' });
    try {
      const { user, payload } = await service.verify(token);
      return reply.send({ valid: true, user: { id: user.id, email: user.email, role: user.role }, payload });
    } catch (e: any) {
      return reply.status(401).send({ valid: false, error: e.message });
    }
  });

  // JWKS
  app.get('/.well-known/jwks.json', async (_req, reply) => {
    const jwks = await getJwks();
    return reply.send(jwks);
  });

  // Password reset (demo: increments token_version → all prior tokens invalid)
  app.post('/api/auth/password-reset/confirm', async (req, reply) => {
    const { email } = req.body as any;
    if (!email) return reply.status(400).send({ error: 'Email required' });
    const u = await findUserByEmail(email);
    if (!u) return reply.status(404).send({ error: 'User not found' });
    await service.changePassword(u.id);
    return reply.send({ message: 'Password reset - all sessions invalidated' });
  });
}
