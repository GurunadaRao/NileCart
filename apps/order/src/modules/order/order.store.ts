import { getPool, isDbReady } from '../../lib/db.js';

export type OrderStatus = 'PENDING' | 'RESERVED' | 'PAID' | 'CONFIRMED' | 'FAILED' | 'CANCELLED';

export interface OrderRow {
  id: string;
  user_id: string;
  status: OrderStatus;
  total_amount: number;
  currency: string;
  idempotency_key: string;
  version: number;
  created_at: string;
  updated_at: string;
}
export interface OrderItem {
  order_id: string;
  sku: string;
  name: string | null;
  quantity: number;
  unit_price: number;
}
export interface SagaState {
  order_id: string;
  step_index: number;
  status: 'running' | 'completed' | 'compensating' | 'failed';
  completed_steps: string[];
  error: string | null;
  updated_at: string;
}
export interface OutboxRow {
  id: number;
  aggregate_id: string;
  event_type: string;
  payload: any;
  published: boolean;
  created_at: string;
}

// ───────────────────────── PostgreSQL store ─────────────────────────
class PgStore {
  async createOrder(order: OrderRow, items: OrderItem[]): Promise<{ order: OrderRow; created: boolean }> {
    const p = getPool()!;
    const client = await p.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query(
        `INSERT INTO orders (id, user_id, status, total_amount, currency, idempotency_key, version)
         VALUES ($1,$2,$3,$4,$5,$6,0)
         ON CONFLICT (idempotency_key) DO UPDATE SET user_id=orders.user_id RETURNING *`,
        [order.id, order.user_id, order.status, order.total_amount, order.currency, order.idempotency_key],
      );
      const row = r.rows[0] as OrderRow;
      // New order iff no items have been persisted for it yet.
      const existingItems = await client.query('SELECT 1 FROM order_items WHERE order_id=$1', [order.id]);
      const isNew = existingItems.rows.length === 0;
      if (isNew) {
        for (const it of items) {
          await client.query(
            `INSERT INTO order_items (order_id, sku, name, quantity, unit_price) VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT DO NOTHING`,
            [it.order_id, it.sku, it.name, it.quantity, it.unit_price],
          );
        }
        await client.query(
          `INSERT INTO saga_state (order_id, step_index, status, completed_steps) VALUES ($1,0,'running','{}')`,
          [order.id],
        );
        await client.query(
          `INSERT INTO order_audit (order_id, action, to_status) VALUES ($1,'create',$2)`,
          [order.id, order.status],
        );
      }
      await client.query('COMMIT');
      return { order: row, created: isNew };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }

  async getOrder(id: string) {
    const p = getPool()!;
    const r = await p.query('SELECT * FROM orders WHERE id=$1', [id]);
    return (r.rows[0] as OrderRow) || null;
  }
  async getItems(id: string) {
    const p = getPool()!;
    const r = await p.query('SELECT * FROM order_items WHERE order_id=$1', [id]);
    return r.rows as OrderItem[];
  }
  async listOrders(userId?: string, limit = 100) {
    const p = getPool()!;
    const r = await p.query(
      userId
        ? 'SELECT * FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2'
        : 'SELECT * FROM orders ORDER BY created_at DESC LIMIT $1',
      userId ? [userId, limit] : [limit],
    );
    return r.rows as OrderRow[];
  }
  async setStatus(id: string, status: OrderStatus, fromStatus?: OrderStatus | null) {
    const p = getPool()!;
    const client = await p.connect();
    try {
      await client.query('BEGIN');
      const cur = await client.query('SELECT status, version FROM orders WHERE id=$1 FOR UPDATE', [id]);
      const row = cur.rows[0] as OrderRow;
      const r = await client.query(
        'UPDATE orders SET status=$2, version=version+1, updated_at=NOW() WHERE id=$1 AND version=$3 RETURNING *',
        [id, status, row.version],
      );
      await client.query(
        'INSERT INTO order_audit (order_id, action, from_status, to_status) VALUES ($1,$2,$3,$4)',
        [id, 'transition', fromStatus ?? row.status, status],
      );
      await client.query('COMMIT');
      return r.rows[0] as OrderRow;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  async upsertSaga(state: SagaState) {
    const p = getPool()!;
    await p.query(
      `INSERT INTO saga_state (order_id, step_index, status, completed_steps, error)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (order_id) DO UPDATE SET step_index=$2, status=$3, completed_steps=$4, error=$5, updated_at=NOW()`,
      [state.order_id, state.step_index, state.status, state.completed_steps, state.error],
    );
  }
  async getSaga(orderId: string) {
    const p = getPool()!;
    const r = await p.query('SELECT * FROM saga_state WHERE order_id=$1', [orderId]);
    return (r.rows[0] as SagaState) || null;
  }
  async appendCompletedStep(orderId: string, step: string) {
    const p = getPool()!;
    await p.query(
      `UPDATE saga_state SET completed_steps = array_append(completed_steps, $2), updated_at=NOW() WHERE order_id=$1`,
      [orderId, step],
    );
  }
  async setSagaStatus(orderId: string, status: SagaState['status'], error?: string | null) {
    const p = getPool()!;
    await p.query(
      `UPDATE saga_state SET status=$2, error=$3, updated_at=NOW() WHERE order_id=$1`,
      [orderId, status, error ?? null],
    );
  }
  async insertOutbox(event_type: string, aggregate_id: string, payload: any) {
    const p = getPool()!;
    await p.query(
      'INSERT INTO outbox (aggregate_id, event_type, payload) VALUES ($1,$2,$3)',
      [aggregate_id, event_type, JSON.stringify(payload)],
    );
  }
  async getUnpublishedOutbox(limit: number) {
    const p = getPool()!;
    const r = await p.query(
      'SELECT * FROM outbox WHERE published=false ORDER BY id ASC LIMIT $1',
      [limit],
    );
    return r.rows.map((x: any) => ({ ...x, payload: typeof x.payload === 'string' ? JSON.parse(x.payload) : x.payload })) as OutboxRow[];
  }
  async markPublished(ids: number[]) {
    if (ids.length === 0) return;
    const p = getPool()!;
    await p.query('UPDATE outbox SET published=true WHERE id = ANY($1)', [ids]);
  }
  async insertAudit(orderId: string, action: string, from: OrderStatus | null, to: OrderStatus | null, meta?: any) {
    const p = getPool()!;
    await p.query(
      'INSERT INTO order_audit (order_id, action, from_status, to_status, meta) VALUES ($1,$2,$3,$4,$5)',
      [orderId, action, from, to, meta ? JSON.stringify(meta) : null],
    );
  }
  async findStuckSagas(before: Date, limit: number) {
    const p = getPool()!;
    const r = await p.query(
      `SELECT * FROM saga_state WHERE status IN ('running','compensating') AND updated_at < $1 ORDER BY updated_at ASC LIMIT $2`,
      [before, limit],
    );
    return r.rows as SagaState[];
  }
}

// ───────────────────────── In-memory store ─────────────────────────
class MemStore {
  private orders = new Map<string, OrderRow>();
  private items = new Map<string, OrderItem[]>();
  private sagas = new Map<string, SagaState>();
  private outbox: OutboxRow[] = [];
  private outboxId = 1;
  private idempotency = new Map<string, string>(); // key -> order id
  private lock: Promise<any> = Promise.resolve();

  private withLock<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => {});
    return run;
  }

  async createOrder(order: OrderRow, items: OrderItem[]): Promise<{ order: OrderRow; created: boolean }> {
    return this.withLock(async () => {
      const existingId = this.idempotency.get(order.idempotency_key);
      if (existingId) {
        return { order: this.orders.get(existingId)!, created: false };
      }
      this.orders.set(order.id, order);
      this.items.set(order.id, items);
      this.sagas.set(order.id, {
        order_id: order.id,
        step_index: 0,
        status: 'running',
        completed_steps: [],
        error: null,
        updated_at: new Date().toISOString(),
      });
      this.idempotency.set(order.idempotency_key, order.id);
      return { order, created: true };
    });
  }
  async getOrder(id: string) {
    return this.orders.get(id) || null;
  }
  async getItems(id: string) {
    return this.items.get(id) || [];
  }
  async listOrders(userId?: string, limit = 100) {
    return Array.from(this.orders.values())
      .filter((o) => !userId || o.user_id === userId)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }
  async setStatus(id: string, status: OrderStatus, fromStatus?: OrderStatus | null) {
    return this.withLock(async () => {
      const row = this.orders.get(id);
      if (!row) throw new Error('order not found');
      row.status = status;
      row.version += 1;
      row.updated_at = new Date().toISOString();
      return { ...row };
    });
  }
  async upsertSaga(state: SagaState) {
    this.sagas.set(state.order_id, state);
  }
  async getSaga(orderId: string) {
    return this.sagas.get(orderId) || null;
  }
  async appendCompletedStep(orderId: string, step: string) {
    const s = this.sagas.get(orderId);
    if (s && !s.completed_steps.includes(step)) s.completed_steps.push(step);
  }
  async setSagaStatus(orderId: string, status: SagaState['status'], error?: string | null) {
    const s = this.sagas.get(orderId);
    if (s) {
      s.status = status;
      s.error = error ?? null;
      s.updated_at = new Date().toISOString();
    }
  }
  async insertOutbox(event_type: string, aggregate_id: string, payload: any) {
    this.outbox.push({
      id: this.outboxId++,
      aggregate_id,
      event_type,
      payload,
      published: false,
      created_at: new Date().toISOString(),
    });
  }
  async getUnpublishedOutbox(limit: number) {
    return this.outbox.filter((o) => !o.published).slice(0, limit);
  }
  async markPublished(ids: number[]) {
    for (const o of this.outbox) if (ids.includes(o.id)) o.published = true;
  }
  async insertAudit() {
    /* audit retained in PG only; memory store skips */
  }
  async findStuckSagas(before: Date, limit: number) {
    return Array.from(this.sagas.values())
      .filter((s) => (s.status === 'running' || s.status === 'compensating') && new Date(s.updated_at) < before)
      .slice(0, limit);
  }
}

let pgStore: PgStore | null = null;
let memStore: MemStore | null = null;

export async function getStore(): Promise<PgStore | MemStore> {
  if (await isDbReady()) {
    if (!pgStore) pgStore = new PgStore();
    return pgStore;
  }
  if (!memStore) memStore = new MemStore();
  return memStore;
}
