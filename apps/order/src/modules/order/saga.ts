import { getStore } from './order.store.js';
import type { OrderRow, OrderItem, SagaState } from './order.store.js';
import { getClients } from '../../lib/downstream.js';

export interface SagaContext {
  orderId: string;
  userId: string;
  items: OrderItem[];
  amount: number;
  currency: string;
}

interface Step {
  name: string;
  run: (ctx: SagaContext) => Promise<void>;
}

const clients = () => getClients();

const steps: Step[] = [
  {
    name: 'reserve',
    run: async (ctx) => {
      const store = await getStore();
      const res = await clients().reserveInventory(
        ctx.orderId,
        ctx.items.map((i) => ({ sku: i.sku, quantity: i.quantity })),
      );
      for (const r of res) {
        await store.appendCompletedStep(ctx.orderId, `reserve|${r.sku}|${r.reservationId}`);
      }
      await store.setStatus(ctx.orderId, 'RESERVED');
      await store.insertOutbox('OrderReserved', ctx.orderId, { orderId: ctx.orderId, items: ctx.items });
    },
  },
  {
    name: 'charge',
    run: async (ctx) => {
      const store = await getStore();
      const result = await clients().chargePayment({
        orderId: ctx.orderId,
        userId: ctx.userId,
        amount: ctx.amount,
        currency: ctx.currency,
      });
      if (result.status !== 'succeeded') throw new Error(`payment_failed:${result.chargeId}`);
      await store.appendCompletedStep(ctx.orderId, `charge|${result.chargeId}`);
      await store.setStatus(ctx.orderId, 'PAID');
      await store.insertOutbox('OrderPaid', ctx.orderId, { orderId: ctx.orderId, amount: ctx.amount });
    },
  },
];

async function compensateAll(ctx: SagaContext, markers: string[]) {
  const reserves = markers
    .filter((m) => m.startsWith('reserve|'))
    .map((m) => {
      const [, sku, reservationId] = m.split('|');
      return { sku, reservationId };
    })
    .reverse();
  if (reserves.length) await clients().releaseInventory(reserves).catch(() => {});
  const charges = markers
    .filter((m) => m.startsWith('charge|'))
    .map((m) => m.split('|')[1])
    .reverse();
  for (const chargeId of charges) {
    await clients().refundPayment({ chargeId, orderId: ctx.orderId }).catch(() => {});
  }
}

/** Execute (or resume) the saga for an order. Safe to call repeatedly (idempotent per step). */
export async function runSaga(orderId: string): Promise<void> {
  const store = await getStore();
  const saga = await store.getSaga(orderId);
  if (!saga) return;
  if (saga.status === 'completed' || saga.status === 'failed') return;

  const order: OrderRow | null = await store.getOrder(orderId);
  if (!order) return;
  const items: OrderItem[] = await store.getItems(orderId);
  const amount = items.reduce((s, i) => s + Number(i.unit_price) * i.quantity, 0);
  const ctx: SagaContext = { orderId, userId: order.user_id, items, amount, currency: order.currency };

  const completed = saga.completed_steps;

  for (let i = saga.step_index; i < steps.length; i++) {
    try {
      await steps[i].run(ctx);
      await store.upsertSaga({
        order_id: orderId,
        step_index: i + 1,
        status: 'running',
        completed_steps: completed,
        error: null,
        updated_at: new Date().toISOString(),
      });
    } catch (e: any) {
      console.warn(`[saga] step ${steps[i].name} failed for ${orderId}:`, e.message);
      await store.setSagaStatus(orderId, 'compensating', e.message);
      await compensateAll(ctx, completed);
      await store.setSagaStatus(orderId, 'failed', e.message);
      await store.setStatus(orderId, 'FAILED');
      await store.insertOutbox('OrderFailed', orderId, { orderId, reason: e.message });
      return;
    }
  }

  await store.setStatus(orderId, 'CONFIRMED');
  await store.setSagaStatus(orderId, 'completed');
  await store.insertOutbox('OrderConfirmed', orderId, { orderId, amount, currency: order.currency });
}

/** Recovery: resume stuck sagas from their last completed step (FR-ORD-004). */
export async function recoverStuckSagas(before: Date, limit = 50): Promise<number> {
  const store = await getStore();
  const stuck = await store.findStuckSagas(before, limit);
  let resumed = 0;
  for (const s of stuck as SagaState[]) {
    console.log(`[recovery] resuming saga for ${s.order_id} at step ${s.step_index}`);
    await runSaga(s.order_id).catch((e) => console.warn('[recovery] error', e.message));
    resumed++;
  }
  return resumed;
}
