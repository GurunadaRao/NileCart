import { randomUUID } from 'node:crypto';
import { config } from '../../config.js';
import {
  getStore,
  InsufficientStockError,
  NotFoundError,
  ConflictError,
} from '../../db/store.js';
import { isRedisReady, hotAvailable, warmHot } from '../../lib/redis.js';
import { publishEvent } from '../../lib/kafka.js';
import type { InventoryRow, ReservationRow } from '../../db/store.js';

export const inventoryService = {
  async getStock(sku: string): Promise<InventoryRow> {
    const store = await getStore();
    const row = await store.getRow(sku);
    if (!row) throw new NotFoundError(`SKU ${sku}`);
    return row;
  },

  async listStock(limit = 100): Promise<InventoryRow[]> {
    const store = await getStore();
    return store.listRows(Math.min(limit, 1000));
  },

  async upsert(input: { sku: string; available: number; reserved?: number }): Promise<InventoryRow> {
    const store = await getStore();
    const row = await store.upsertRow(input.sku, input.available, input.reserved ?? 0);
    if (await isRedisReady()) await warmHot(input.sku, row.available);
    await publishEvent('StockUpdated', { sku: row.sku, available: row.available, reserved: row.reserved });
    return row;
  },

  async reserve(input: { sku: string; quantity: number; orderId?: string; ttlMs?: number }): Promise<{
    reservation: ReservationRow;
    row: InventoryRow;
  }> {
    // Hot-SKU gate (FR-INV-004): fast reject when Redis cache says sold out.
    if (await isRedisReady()) {
      const cached = await hotAvailable(input.sku);
      if (cached !== null && cached < input.quantity) {
        throw new InsufficientStockError(input.sku, cached, input.quantity);
      }
    }
    const store = await getStore();
    const reservationId = randomUUID();
    const ttl = input.ttlMs ?? config.reservationTtlMs;
    const expiresAt = new Date(Date.now() + ttl);
    const result = await store.reserve(input.sku, input.quantity, reservationId, expiresAt, input.orderId ?? null);
    if (await isRedisReady()) await warmHot(input.sku, result.row.available);
    await publishEvent('InventoryReserved', {
      sku: input.sku,
      reservationId,
      quantity: input.quantity,
      orderId: input.orderId,
      expiresAt: expiresAt.toISOString(),
    });
    return result;
  },

  async commit(input: { sku: string; reservationId: string }): Promise<{
    reservation: ReservationRow;
    row: InventoryRow;
  }> {
    const store = await getStore();
    const result = await store.commit(input.sku, input.reservationId);
    if (await isRedisReady()) await warmHot(input.sku, result.row.available);
    await publishEvent('InventoryCommitted', {
      sku: input.sku,
      reservationId: input.reservationId,
      quantity: result.reservation.quantity,
    });
    return result;
  },

  async release(input: { sku: string; reservationId: string }): Promise<{
    reservation: ReservationRow;
    row: InventoryRow;
  }> {
    const store = await getStore();
    const result = await store.release(input.sku, input.reservationId);
    if (await isRedisReady()) await warmHot(input.sku, result.row.available);
    await publishEvent('InventoryReleased', {
      sku: input.sku,
      reservationId: input.reservationId,
      quantity: result.reservation.quantity,
    });
    return result;
  },

  /** Sweeper: release expired reservations (FR-INV-005). */
  async sweepExpired(limit = 100): Promise<number> {
    const store = await getStore();
    const expired = await store.findExpiredReservations(new Date(), limit);
    let released = 0;
    for (const res of expired) {
      try {
        const result = await store.release(res.sku, res.id);
        if (await isRedisReady()) await warmHot(res.sku, result.row.available);
        await publishEvent('InventoryReleased', {
          sku: res.sku,
          reservationId: res.id,
          quantity: res.quantity,
          reason: 'expired',
        });
        released++;
      } catch {
        // already committed/released by another worker; mark expired
        await store.setReservationStatus(res.id, 'expired');
      }
    }
    return released;
  },

  /** Reconcile Redis hot cache from the authoritative store (FR-INV-006). */
  async reconcile(limit = 1000): Promise<number> {
    if (!(await isRedisReady())) return 0;
    const rows = await this.listStock(limit);
    for (const r of rows) await warmHot(r.sku, r.available);
    return rows.length;
  },
};

export { InsufficientStockError, NotFoundError, ConflictError };
