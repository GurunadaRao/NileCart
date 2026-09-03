import { randomUUID } from 'node:crypto';
import { getStore } from './order.store.js';
import type { OrderRow, OrderItem } from './order.store.js';
import { runSaga } from './saga.js';

export interface CreateOrderInput {
  userId: string;
  items: { sku: string; name?: string; quantity: number; unitPrice: number }[];
  idempotencyKey?: string;
  currency?: string;
}

export const orderService = {
  async create(input: CreateOrderInput): Promise<{ order: OrderRow; items: OrderItem[]; created: boolean }> {
    if (!input.items.length) throw Object.assign(new Error('Order must contain at least one item'), { statusCode: 400 });
    const store = await getStore();
    const id = randomUUID();
    const idempotencyKey = input.idempotencyKey || randomUUID();
    const currency = input.currency || 'USD';
    const total = input.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const items: OrderItem[] = input.items.map((i) => ({
      order_id: id,
      sku: i.sku,
      name: i.name ?? null,
      quantity: i.quantity,
      unit_price: i.unitPrice,
    }));
    const order: OrderRow = {
      id,
      user_id: input.userId,
      status: 'PENDING',
      total_amount: Math.round(total * 100) / 100,
      currency,
      idempotency_key: idempotencyKey,
      version: 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const { order: savedOrder, created } = await store.createOrder(order, items);

    if (created) {
      await store.insertOutbox('OrderCreated', savedOrder.id, { orderId: savedOrder.id, userId: input.userId, items, amount: savedOrder.total_amount });
      // Orchestrate asynchronously (FR-ORD-002); client polls status.
      runSaga(savedOrder.id).catch((e) => console.error('[saga] background error', e));
    } else {
      // Idempotent: resume a possibly-stuck saga for the existing order.
      runSaga(savedOrder.id).catch(() => {});
    }

    return { order: savedOrder, items: await store.getItems(savedOrder.id), created };
  },

  async get(id: string): Promise<{ order: OrderRow; items: OrderItem[] } | null> {
    const store = await getStore();
    const order = await store.getOrder(id);
    if (!order) return null;
    return { order, items: await store.getItems(id) };
  },

  async list(userId?: string, limit = 100): Promise<OrderRow[]> {
    const store = await getStore();
    return store.listOrders(userId, limit);
  },
};
