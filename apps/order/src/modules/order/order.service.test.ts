import { describe, it, expect, beforeEach } from 'vitest';
import { setClients } from '../../lib/downstream.js';
import type { DownstreamClients, ReserveResult } from '../../lib/downstream.js';
import { orderService } from './order.service.js';
import { runSaga } from './saga.js';
import { getStore } from './order.store.js';

function successClients(): DownstreamClients & { reserveCalls: any[]; releaseCalls: any[]; refundCalls: any[] } {
  return {
    reserveCalls: [] as any[],
    releaseCalls: [] as any[],
    refundCalls: [] as any[],
    async reserveInventory(orderId: string, items: { sku: string; quantity: number }[]) {
      this.reserveCalls.push(items);
      return items.map((i) => ({ sku: i.sku, reservationId: `res-${i.sku}`, quantity: i.quantity })) as ReserveResult[];
    },
    async releaseInventory(items: { sku: string; reservationId: string }[]) {
      this.releaseCalls.push(items);
    },
    async chargePayment(input: any) {
      return { chargeId: `chg-${input.orderId}`, status: 'succeeded' as const };
    },
    async refundPayment(input: any) {
      this.refundCalls.push(input);
    },
  } satisfies DownstreamClients & { reserveCalls: any[]; releaseCalls: any[]; refundCalls: any[] };
}

async function waitFor(id: string, status: string, timeoutMs = 3000) {
  const store = await getStore();
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const o = await store.getOrder(id);
    if (o && o.status === status) return o;
    await new Promise((r) => setTimeout(r, 20));
  }
  return store.getOrder(id);
}

describe('order.service + saga', () => {
  it('creates order and runs saga to CONFIRMED (happy path)', async () => {
    const clients = successClients();
    setClients(clients);
    const res = await orderService.create({
      userId: 'u1',
      idempotencyKey: 'idem-1',
      items: [
        { sku: 'A', quantity: 2, unitPrice: 10 },
        { sku: 'B', quantity: 1, unitPrice: 5 },
      ],
    });
    expect(res.created).toBe(true);
    expect(res.order.status).toBe('PENDING');
    await runSaga(res.order.id);
    const final = await waitFor(res.order.id, 'CONFIRMED');
    expect(final!.status).toBe('CONFIRMED');
    expect(clients.reserveCalls.length).toBeGreaterThan(0);
    expect(clients.releaseCalls.length).toBe(0); // no compensation on success
  });

  it('is idempotent on repeated idempotency key', async () => {
    const clients = successClients();
    setClients(clients);
    const a = await orderService.create({ userId: 'u1', idempotencyKey: 'idem-2', items: [{ sku: 'A', quantity: 1, unitPrice: 5 }] });
    const b = await orderService.create({ userId: 'u1', idempotencyKey: 'idem-2', items: [{ sku: 'A', quantity: 1, unitPrice: 5 }] });
    expect(a.order.id).toBe(b.order.id);
    expect(b.created).toBe(false);
  });

  it('compensates (releases inventory) when payment fails', async () => {
    const clients = successClients();
    clients.chargePayment = async () => ({ chargeId: 'chg-fail', status: 'failed' });
    setClients(clients);
    const res = await orderService.create({
      userId: 'u1',
      idempotencyKey: 'idem-3',
      items: [{ sku: 'A', quantity: 3, unitPrice: 7 }],
    });
    await runSaga(res.order.id);
    const final = await waitFor(res.order.id, 'FAILED');
    expect(final!.status).toBe('FAILED');
    expect(clients.releaseCalls.length).toBeGreaterThan(0); // inventory released
  });

  it('writes order events to the outbox', async () => {
    const clients = successClients();
    setClients(clients);
    const res = await orderService.create({
      userId: 'u1',
      idempotencyKey: 'idem-4',
      items: [{ sku: 'A', quantity: 1, unitPrice: 4 }],
    });
    await runSaga(res.order.id);
    await waitFor(res.order.id, 'CONFIRMED');
    const store = await getStore();
    const unpublished = await store.getUnpublishedOutbox(100);
    const types = unpublished.map((o) => o.event_type);
    expect(types).toContain('OrderCreated');
    expect(types).toContain('OrderReserved');
    expect(types).toContain('OrderPaid');
    expect(types).toContain('OrderConfirmed');
  });
});
