import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { config } from '../../config.js';
import { isRedisReady } from '../../lib/redis.js';
import { cartService } from './cart.service.js';
import { addItemSchema, updateItemSchema, mergeSchema } from './cart.schema.js';
import type { CartIdentity } from '../../lib/cartStore.js';

const COOKIE = 'cart_id';

function getIdentity(req: any): { identity: CartIdentity; guestId?: string } {
  const userId = req.headers[config.userHeader];
  if (typeof userId === 'string' && userId.length) {
    return { identity: { userId } };
  }
  const guestId = req.cookies?.[COOKIE];
  if (typeof guestId === 'string' && guestId.length) {
    return { identity: { guestId }, guestId };
  }
  const fresh = randomUUID();
  return { identity: { guestId: fresh }, guestId: fresh };
}

function setGuestCookie(reply: any, guestId: string) {
  reply.setCookie(COOKIE, guestId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: config.cartTtlSeconds,
  });
}

export async function cartRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({
    status: 'ok',
    redis: await isRedisReady(),
  }));

  app.get('/api/v1/cart/health', async () => ({
    status: 'ok',
    redis: await isRedisReady(),
  }));

  // Retrieve current cart (guest or authenticated).
  app.get('/api/v1/cart', async (req, reply) => {
    const { identity, guestId } = getIdentity(req);
    if (guestId) setGuestCookie(reply, guestId);
    const cart = await cartService.get(identity);
    return { cart, totals: cartService.totals(cart) };
  });

  // Add item (resolves price/name from Catalog when not provided).
  app.post('/api/v1/cart/items', async (req, reply) => {
    const { identity, guestId } = getIdentity(req);
    if (guestId) setGuestCookie(reply, guestId);
    const parsed = addItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    try {
      const cart = await cartService.addItem(identity, parsed.data);
      return reply.code(200).send({ cart, totals: cartService.totals(cart) });
    } catch (e: any) {
      if (e.statusCode) return reply.code(e.statusCode).send({ error: e.message });
      throw e;
    }
  });

  // Update item quantity. :id is the SKU.
  app.put('/api/v1/cart/items/:id', async (req, reply) => {
    const { identity, guestId } = getIdentity(req);
    if (guestId) setGuestCookie(reply, guestId);
    const parsed = updateItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const { id } = req.params as { id: string };
    try {
      const cart = await cartService.updateItem(identity, id, parsed.data);
      return { cart, totals: cartService.totals(cart) };
    } catch (e: any) {
      if (e.statusCode === 404) return reply.code(404).send({ error: 'not_found' });
      throw e;
    }
  });

  // Remove item. :id is the SKU.
  app.delete('/api/v1/cart/items/:id', async (req, reply) => {
    const { identity } = getIdentity(req);
    const { id } = req.params as { id: string };
    const cart = await cartService.removeItem(identity, id);
    return { cart, totals: cartService.totals(cart) };
  });

  // Clear cart (e.g., on checkout completion — FR-CRT-005).
  app.delete('/api/v1/cart', async (req, reply) => {
    const { identity } = getIdentity(req);
    await cartService.clear(identity);
    return reply.code(204).send();
  });

  // Merge a guest cart into the authenticated user's cart (FR-CRT-007).
  app.post('/api/v1/cart/merge', async (req, reply) => {
    const userId = req.headers[config.userHeader];
    if (typeof userId !== 'string' || !userId.length) {
      return reply.code(401).send({ error: 'authentication_required' });
    }
    const parsed = mergeSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const cart = await cartService.merge(userId, parsed.data.guestCartId);
    return { cart, totals: cartService.totals(cart) };
  });
}
