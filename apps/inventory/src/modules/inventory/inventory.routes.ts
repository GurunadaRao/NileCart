import type { FastifyInstance } from 'fastify';
import { isDbReady } from '../../lib/db.js';
import { isRedisReady } from '../../lib/redis.js';
import { inventoryService } from './inventory.service.js';
import { upsertSchema, reserveSchema, commitSchema, releaseSchema } from './inventory.schema.js';
import { InsufficientStockError, NotFoundError, ConflictError } from './inventory.service.js';

function fail(reply: any, e: any) {
  const status = e.statusCode || 500;
  if (status >= 500) console.error(e);
  return reply.code(status).send({ error: e.message || 'internal_server_error' });
}

export async function inventoryRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({
    status: 'ok',
    db: await isDbReady(),
    redis: await isRedisReady(),
  }));

  app.get('/api/v1/inventory/health', async () => ({
    status: 'ok',
    db: await isDbReady(),
    redis: await isRedisReady(),
  }));

  app.get('/api/v1/inventory', async (req) => {
    const limit = Math.min(parseInt((req.query as any).limit || '100', 10) || 100, 1000);
    return { stocks: await inventoryService.listStock(limit) };
  });

  app.get('/api/v1/inventory/:sku', async (req, reply) => {
    const { sku } = req.params as { sku: string };
    try {
      return { stock: await inventoryService.getStock(sku) };
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.post('/api/v1/inventory', async (req, reply) => {
    const parsed = upsertSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const row = await inventoryService.upsert(parsed.data);
    return reply.code(201).send({ stock: row });
  });

  app.post('/api/v1/inventory/:sku/reserve', async (req, reply) => {
    const { sku } = req.params as { sku: string };
    const parsed = reserveSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    try {
      const result = await inventoryService.reserve({ sku, ...parsed.data });
      return reply.code(201).send(result);
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.post('/api/v1/inventory/:sku/commit', async (req, reply) => {
    const { sku } = req.params as { sku: string };
    const parsed = commitSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    try {
      const result = await inventoryService.commit({ sku, reservationId: parsed.data.reservationId });
      return reply.code(200).send(result);
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.post('/api/v1/inventory/:sku/release', async (req, reply) => {
    const { sku } = req.params as { sku: string };
    const parsed = releaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    try {
      const result = await inventoryService.release({ sku, reservationId: parsed.data.reservationId });
      return reply.code(200).send(result);
    } catch (e) {
      return fail(reply, e);
    }
  });
}
