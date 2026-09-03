import { randomUUID } from 'node:crypto';
import { getPool, isDbReady } from '../lib/db.js';
import { config } from '../config.js';

export interface InventoryRow {
  sku: string;
  available: number;
  reserved: number;
  version: number;
  updated_at: string;
}
export interface ReservationRow {
  id: string;
  sku: string;
  quantity: number;
  status: 'reserved' | 'committed' | 'released' | 'expired';
  order_id: string | null;
  created_at: string;
  expires_at: string;
  committed_at: string | null;
}
export interface ReserveResult {
  reservation: ReservationRow;
  row: InventoryRow;
}
export interface CommitResult {
  reservation: ReservationRow;
  row: InventoryRow;
}
export interface ReleaseResult {
  reservation: ReservationRow;
  row: InventoryRow;
}

export class InsufficientStockError extends Error {
  constructor(sku: string, available: number, requested: number) {
    super(`Insufficient stock for ${sku}: ${available} available, ${requested} requested`);
    this.name = 'InsufficientStockError';
    (this as any).statusCode = 409;
  }
}
export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} not found`);
    this.name = 'NotFoundError';
    (this as any).statusCode = 404;
  }
}
export class ConflictError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = 'ConflictError';
    (this as any).statusCode = 409;
  }
}

export interface InventoryStore {
  getRow(sku: string): Promise<InventoryRow | null>;
  listRows(limit: number): Promise<InventoryRow[]>;
  upsertRow(sku: string, available: number, reserved?: number): Promise<InventoryRow>;
  reserve(
    sku: string,
    quantity: number,
    reservationId: string,
    expiresAt: Date,
    orderId?: string | null,
  ): Promise<ReserveResult>;
  commit(sku: string, reservationId: string): Promise<CommitResult>;
  release(sku: string, reservationId: string): Promise<ReleaseResult>;
  findExpiredReservations(now: Date, limit: number): Promise<ReservationRow[]>;
  setReservationStatus(id: string, status: ReservationRow['status'], committedAt?: Date | null): Promise<void>;
}

// ───────────────────────── PostgreSQL store ─────────────────────────
class PgStore implements InventoryStore {
  async getRow(sku: string) {
    const p = getPool()!;
    const r = await p.query('SELECT * FROM inventory WHERE sku=$1', [sku]);
    return (r.rows[0] as InventoryRow) || null;
  }
  async listRows(limit: number) {
    const p = getPool()!;
    const r = await p.query('SELECT * FROM inventory ORDER BY sku ASC LIMIT $1', [limit]);
    return r.rows as InventoryRow[];
  }
  async upsertRow(sku: string, available: number, reserved = 0) {
    const p = getPool()!;
    const r = await p.query(
      `INSERT INTO inventory (sku, available, reserved) VALUES ($1,$2,$3)
       ON CONFLICT (sku) DO UPDATE SET available=$2, reserved=$2*0+$3, version=inventory.version+1, updated_at=NOW()
       RETURNING *`,
      [sku, available, reserved],
    );
    return r.rows[0] as InventoryRow;
  }
  async reserve(sku: string, quantity: number, reservationId: string, expiresAt: Date, orderId?: string | null) {
    const p = getPool()!;
    const client = await p.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query('SELECT available, reserved, version FROM inventory WHERE sku=$1 FOR UPDATE', [sku]);
      if (!r.rows[0]) {
        await client.query('ROLLBACK');
        throw new NotFoundError(`SKU ${sku}`);
      }
      const row = r.rows[0] as InventoryRow;
      if (row.available < quantity) {
        await client.query('ROLLBACK');
        throw new InsufficientStockError(sku, row.available, quantity);
      }
      const newAvail = row.available - quantity;
      const newRes = row.reserved + quantity;
      const newVer = row.version + 1;
      await client.query(
        'UPDATE inventory SET available=$2, reserved=$3, version=$4, updated_at=NOW() WHERE sku=$1 AND version=$5',
        [sku, newAvail, newRes, newVer, row.version],
      );
      const resR = await client.query(
        `INSERT INTO reservations (id, sku, quantity, status, order_id, expires_at)
         VALUES ($1,$2,$3,'reserved',$4,$5) RETURNING *`,
        [reservationId, sku, quantity, orderId ?? null, expiresAt],
      );
      await client.query(
        `INSERT INTO inventory_audit (sku, action, delta_available, delta_reserved, available_after, reserved_after, version_after, meta)
         VALUES ($1,'reserve',$2,$3,$4,$5,$6,$7)`,
        [sku, -quantity, quantity, newAvail, newRes, newVer, JSON.stringify({ reservationId, orderId })],
      );
      await client.query('COMMIT');
      return { reservation: resR.rows[0] as ReservationRow, row: { sku, available: newAvail, reserved: newRes, version: newVer, updated_at: new Date().toISOString() } };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  async commit(sku: string, reservationId: string) {
    const p = getPool()!;
    const client = await p.connect();
    try {
      await client.query('BEGIN');
      const resR = await client.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE', [reservationId]);
      const res = resR.rows[0] as ReservationRow | undefined;
      if (!res) {
        await client.query('ROLLBACK');
        throw new NotFoundError(`Reservation ${reservationId}`);
      }
      if (res.status === 'committed') {
        await client.query('ROLLBACK');
        throw new ConflictError(`Reservation already committed`);
      }
      if (res.status === 'released') {
        await client.query('ROLLBACK');
        throw new ConflictError(`Reservation already released`);
      }
      if (new Date(res.expires_at) < new Date()) {
        await client.query('ROLLBACK');
        throw new ConflictError(`Reservation expired`);
      }
      const invR = await client.query('SELECT available, reserved, version FROM inventory WHERE sku=$1 FOR UPDATE', [sku]);
      const row = invR.rows[0] as InventoryRow;
      const newRes = row.reserved - res.quantity;
      const newVer = row.version + 1;
      await client.query(
        'UPDATE inventory SET reserved=$2, version=$3, updated_at=NOW() WHERE sku=$1 AND version=$4',
        [sku, newRes, newVer, row.version],
      );
      const committedAt = new Date();
      await client.query('UPDATE reservations SET status=\'committed\', committed_at=$2 WHERE id=$1', [reservationId, committedAt]);
      await client.query(
        `INSERT INTO inventory_audit (sku, action, delta_available, delta_reserved, available_after, reserved_after, version_after, meta)
         VALUES ($1,'commit',$2,$3,$4,$5,$6,$7)`,
        [sku, 0, -res.quantity, row.available, newRes, newVer, JSON.stringify({ reservationId })],
      );
      await client.query('COMMIT');
      const reservation: ReservationRow = { ...res, status: 'committed', committed_at: committedAt.toISOString() };
      return { reservation, row: { sku, available: row.available, reserved: newRes, version: newVer, updated_at: new Date().toISOString() } };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  async release(sku: string, reservationId: string) {
    const p = getPool()!;
    const client = await p.connect();
    try {
      await client.query('BEGIN');
      const resR = await client.query('SELECT * FROM reservations WHERE id=$1 FOR UPDATE', [reservationId]);
      const res = resR.rows[0] as ReservationRow | undefined;
      if (!res) {
        await client.query('ROLLBACK');
        throw new NotFoundError(`Reservation ${reservationId}`);
      }
      if (res.status !== 'reserved') {
        await client.query('ROLLBACK');
        throw new ConflictError(`Reservation cannot be released (status=${res.status})`);
      }
      const invR = await client.query('SELECT available, reserved, version FROM inventory WHERE sku=$1 FOR UPDATE', [sku]);
      const row = invR.rows[0] as InventoryRow;
      const newAvail = row.available + res.quantity;
      const newRes = row.reserved - res.quantity;
      const newVer = row.version + 1;
      await client.query(
        'UPDATE inventory SET available=$2, reserved=$3, version=$4, updated_at=NOW() WHERE sku=$1 AND version=$5',
        [sku, newAvail, newRes, newVer, row.version],
      );
      await client.query('UPDATE reservations SET status=\'released\' WHERE id=$1', [reservationId]);
      await client.query(
        `INSERT INTO inventory_audit (sku, action, delta_available, delta_reserved, available_after, reserved_after, version_after, meta)
         VALUES ($1,'release',$2,$3,$4,$5,$6,$7)`,
        [sku, res.quantity, -res.quantity, newAvail, newRes, newVer, JSON.stringify({ reservationId })],
      );
      await client.query('COMMIT');
      const reservation: ReservationRow = { ...res, status: 'released' };
      return { reservation, row: { sku, available: newAvail, reserved: newRes, version: newVer, updated_at: new Date().toISOString() } };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  async findExpiredReservations(now: Date, limit: number) {
    const p = getPool()!;
    const r = await p.query(
      `SELECT * FROM reservations WHERE status='reserved' AND expires_at < $1 ORDER BY expires_at ASC LIMIT $2`,
      [now, limit],
    );
    return r.rows as ReservationRow[];
  }
  async setReservationStatus(id: string, status: ReservationRow['status'], committedAt?: Date | null) {
    const p = getPool()!;
    if (committedAt !== undefined) {
      await p.query('UPDATE reservations SET status=$2, committed_at=$3 WHERE id=$1', [id, status, committedAt]);
    } else {
      await p.query('UPDATE reservations SET status=$2 WHERE id=$1', [id, status]);
    }
  }
}

// ───────────────────────── In-memory store ─────────────────────────
class MemStore implements InventoryStore {
  private inv = new Map<string, InventoryRow>();
  private res = new Map<string, ReservationRow>();
  private lock: Promise<any> = Promise.resolve();

  private withLock<T>(fn: () => T | Promise<T>): Promise<T> {
    const run = this.lock.then(fn, fn);
    this.lock = run.catch(() => {});
    return run;
  }

  async getRow(sku: string) {
    return this.inv.get(sku) || null;
  }
  async listRows(limit: number) {
    return Array.from(this.inv.values())
      .sort((a, b) => a.sku.localeCompare(b.sku))
      .slice(0, limit);
  }
  async upsertRow(sku: string, available: number, reserved = 0) {
    const existing = this.inv.get(sku);
    const row: InventoryRow = {
      sku,
      available,
      reserved,
      version: (existing?.version ?? 0) + 1,
      updated_at: new Date().toISOString(),
    };
    this.inv.set(sku, row);
    return row;
  }
  async reserve(sku: string, quantity: number, reservationId: string, expiresAt: Date, orderId?: string | null) {
    return this.withLock(async () => {
      const row = this.inv.get(sku);
      if (!row) throw new NotFoundError(`SKU ${sku}`);
      if (row.available < quantity) throw new InsufficientStockError(sku, row.available, quantity);
      const newAvail = row.available - quantity;
      const newRes = row.reserved + quantity;
      const newVer = row.version + 1;
      row.available = newAvail;
      row.reserved = newRes;
      row.version = newVer;
      row.updated_at = new Date().toISOString();
      const reservation: ReservationRow = {
        id: reservationId,
        sku,
        quantity,
        status: 'reserved',
        order_id: orderId ?? null,
        created_at: new Date().toISOString(),
        expires_at: expiresAt.toISOString(),
        committed_at: null,
      };
      this.res.set(reservationId, reservation);
      return { reservation, row: { ...row } };
    });
  }
  async commit(sku: string, reservationId: string) {
    return this.withLock(async () => {
      const res = this.res.get(reservationId);
      if (!res) throw new NotFoundError(`Reservation ${reservationId}`);
      if (res.status === 'committed') throw new ConflictError('Reservation already committed');
      if (res.status === 'released') throw new ConflictError('Reservation already released');
      if (new Date(res.expires_at) < new Date()) throw new ConflictError('Reservation expired');
      const row = this.inv.get(sku)!;
      row.reserved -= res.quantity;
      row.version += 1;
      row.updated_at = new Date().toISOString();
      res.status = 'committed';
      res.committed_at = new Date().toISOString();
      return { reservation: { ...res }, row: { ...row } };
    });
  }
  async release(sku: string, reservationId: string) {
    return this.withLock(async () => {
      const res = this.res.get(reservationId);
      if (!res) throw new NotFoundError(`Reservation ${reservationId}`);
      if (res.status !== 'reserved') throw new ConflictError(`Reservation cannot be released (status=${res.status})`);
      const row = this.inv.get(sku)!;
      row.available += res.quantity;
      row.reserved -= res.quantity;
      row.version += 1;
      row.updated_at = new Date().toISOString();
      res.status = 'released';
      return { reservation: { ...res }, row: { ...row } };
    });
  }
  async findExpiredReservations(now: Date, limit: number) {
    return Array.from(this.res.values())
      .filter((r) => r.status === 'reserved' && new Date(r.expires_at) < now)
      .sort((a, b) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime())
      .slice(0, limit);
  }
  async setReservationStatus(id: string, status: ReservationRow['status'], committedAt?: Date | null) {
    const res = this.res.get(id);
    if (res) {
      res.status = status;
      if (committedAt) res.committed_at = committedAt.toISOString();
    }
  }
}

let pgStore: PgStore | null = null;
let memStore: MemStore | null = null;

export async function getStore(): Promise<InventoryStore> {
  if (await isDbReady()) {
    if (!pgStore) pgStore = new PgStore();
    return pgStore;
  }
  if (!memStore) memStore = new MemStore();
  return memStore;
}
