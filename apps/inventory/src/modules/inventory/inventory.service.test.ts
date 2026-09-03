import { describe, it, expect, beforeEach } from 'vitest';
import { inventoryService } from './inventory.service.js';
import { getStore, NotFoundError } from '../../db/store.js';

beforeEach(async () => {
  const store = await getStore();
  // reset known SKUs in the in-memory store between tests
  for (const sku of ['SKU-1', 'SKU-2']) {
    try {
      await store.getRow(sku);
    } catch {}
  }
});

describe('inventory.service', () => {
  it('upserts and reads stock', async () => {
    const row = await inventoryService.upsert({ sku: 'SKU-1', available: 10 });
    expect(row.available).toBe(10);
    expect(row.reserved).toBe(0);
    const got = await inventoryService.getStock('SKU-1');
    expect(got.available).toBe(10);
  });

  it('reserves stock (two-phase): available--, reserved++', async () => {
    await inventoryService.upsert({ sku: 'SKU-1', available: 10 });
    const { reservation, row } = await inventoryService.reserve({ sku: 'SKU-1', quantity: 3, orderId: 'O1' });
    expect(reservation.status).toBe('reserved');
    expect(row.available).toBe(7);
    expect(row.reserved).toBe(3);
  });

  it('commits a reservation: reserved-- (stock leaves)', async () => {
    await inventoryService.upsert({ sku: 'SKU-1', available: 10 });
    const { reservation } = await inventoryService.reserve({ sku: 'SKU-1', quantity: 3 });
    const { row } = await inventoryService.commit({ sku: 'SKU-1', reservationId: reservation.id });
    expect(row.available).toBe(7);
    expect(row.reserved).toBe(0);
  });

  it('releases a reservation: stock returned', async () => {
    await inventoryService.upsert({ sku: 'SKU-1', available: 10 });
    const { reservation } = await inventoryService.reserve({ sku: 'SKU-1', quantity: 3 });
    const { row } = await inventoryService.release({ sku: 'SKU-1', reservationId: reservation.id });
    expect(row.available).toBe(10);
    expect(row.reserved).toBe(0);
  });

  it('prevents oversell with 409', async () => {
    await inventoryService.upsert({ sku: 'SKU-1', available: 2 });
    await expect(inventoryService.reserve({ sku: 'SKU-1', quantity: 5 })).rejects.toMatchObject({
      statusCode: 409,
    });
    const got = await inventoryService.getStock('SKU-1');
    expect(got.available).toBe(2); // unchanged
  });

  it('rejects double commit', async () => {
    await inventoryService.upsert({ sku: 'SKU-1', available: 10 });
    const { reservation } = await inventoryService.reserve({ sku: 'SKU-1', quantity: 3 });
    await inventoryService.commit({ sku: 'SKU-1', reservationId: reservation.id });
    await expect(inventoryService.commit({ sku: 'SKU-1', reservationId: reservation.id })).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('rejects releasing an already committed reservation', async () => {
    await inventoryService.upsert({ sku: 'SKU-1', available: 10 });
    const { reservation } = await inventoryService.reserve({ sku: 'SKU-1', quantity: 3 });
    await inventoryService.commit({ sku: 'SKU-1', reservationId: reservation.id });
    await expect(inventoryService.release({ sku: 'SKU-1', reservationId: reservation.id })).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('returns 404 for unknown SKU on reserve', async () => {
    await expect(inventoryService.reserve({ sku: 'NOPE', quantity: 1 })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('lists stock', async () => {
    await inventoryService.upsert({ sku: 'SKU-1', available: 5 });
    await inventoryService.upsert({ sku: 'SKU-2', available: 9 });
    const list = await inventoryService.listStock();
    expect(list.map((r) => r.sku).sort()).toEqual(['SKU-1', 'SKU-2']);
  });
});
