import Fastify from 'fastify';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import { config } from './config.js';
import { catalogRoutes } from './modules/catalog/catalog.routes.js';

export async function buildApp() {
  const app = Fastify({ logger: { level: config.isProd ? 'info' : 'debug' } });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: true, credentials: true });
  await app.register(catalogRoutes, { prefix: '/api/v1/catalog' });

  app.get('/', async () => ({ service: 'catalog', version: '0.1.0' }));

  return app;
}
