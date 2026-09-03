import type { FastifyInstance } from 'fastify';
import { isDbReady } from '../../lib/db.js';
import { config } from '../../config.js';
import { orderService } from './order.service.js';
import { createOrderSchema } from './order.schema.js';

function fail(reply: any, e: any) {
  const status = e.statusCode || 500;
  if (status >= 500) console.error(e);
  return reply.code(status).send({ error: e.message || 'internal_server_error' });
}

export async function orderRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({ status: 'ok', db: await isDbReady() }));
  app.get('/api/v1/orders/health', async () => ({ status: 'ok', db: await isDbReady() }));

  app.post('/api/v1/orders', async (req, reply) => {
    const userId = req.headers[config.userHeader];
    if (typeof userId !== 'string' || !userId.length) {
      return reply.code(401).send({ error: 'authentication_required' });
    }
    const parsed = createOrderSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    try {
      const result = await orderService.create({
        userId,
        items: parsed.data.items,
        idempotencyKey: parsed.data.idempotencyKey,
        currency: parsed.data.currency,
      });
      return reply.code(result.created ? 201 : 200).send(result);
    } catch (e) {
      return fail(reply, e);
    }
  });

  app.get('/api/v1/orders/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const result = await orderService.get(id);
    if (!result) return reply.code(404).send({ error: 'not_found' });
    return result;
  });

  app.get('/api/v1/orders', async (req) => {
    const userId = req.headers[config.userHeader];
    const limit = Math.min(parseInt((req.query as any).limit || '100', 10) || 100, 1000);
    return { orders: await orderService.list(typeof userId === 'string' ? userId : undefined, limit) };
  });
}
