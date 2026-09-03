import Fastify, { type FastifyError } from 'fastify';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { authRoutes } from './modules/auth/auth.routes.js';
import { config } from './config.js';

export async function buildApp() {
  const app = Fastify({
    logger: {
      level: config.nodeEnv === 'test' ? 'error' : 'info',
    },
    trustProxy: true,
  });

  await app.register(helmet);
  await app.register(cookie);
  await app.register(cors, {
    origin: ['http://localhost:5173', 'http://localhost:3000'],
    credentials: true,
  });

  await app.register(rateLimit, {
    global: false,
  });

  // Health
  app.get('/health/live', async () => ({ status: 'ok', service: 'identity' }));
  app.get('/health/ready', async () => {
    const { isDbReady } = await import('./lib/db.js');
    const ready = await isDbReady();
    return { status: 'ok', db: ready ? 'connected' : 'memory-fallback', redis: 'ok' };
  });

  await app.register(authRoutes);

  app.setErrorHandler((error: FastifyError, _req, reply) => {
    const status = (error as any).statusCode || 500;
    reply.status(status).send({ error: error.message || 'Internal error' });
  });

  return app;
}
