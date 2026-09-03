import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/kafka.js', () => ({
  publishEvent: vi.fn().mockResolvedValue(undefined),
  getProducer: vi.fn().mockResolvedValue(null),
  disconnectKafka: vi.fn().mockResolvedValue(undefined),
  createConsumer: vi.fn(),
}));

import { catalogService } from './catalog.service.js';
import { createProductSchema } from './catalog.schema.js';
import { __clearMem } from '../../lib/db.js';

const sample = createProductSchema.parse({
  sku: 'TEST-SKU-001',
  name: 'Test Widget',
  description: 'A widget for testing',
  category: 'TestCat',
  brand: 'TestBrand',
  price: 42.5,
});

describe('catalog service (memory fallback)', () => {
  beforeEach(() => {
    __clearMem();
  });

  it('creates and reads a product', async () => {
    const created = await catalogService.create(sample);
    expect(created.id).toBeTruthy();
    expect(created.sku).toBe('TEST-SKU-001');
    const fetched = await catalogService.getById(created.id);
    expect(fetched?.name).toBe('Test Widget');
  });

  it('rejects duplicate SKU', async () => {
    await catalogService.create(sample);
    await expect(catalogService.create(sample)).rejects.toMatchObject({ statusCode: 409 });
  });

  it('lists products with cursor pagination', async () => {
    for (let i = 0; i < 5; i++) {
      await catalogService.create(createProductSchema.parse({ ...sample, sku: `TEST-SKU-${i}`, name: `Widget ${i}` }));
    }
    const page = await catalogService.list({ size: 2 });
    expect(page.items.length).toBe(2);
    expect(page.nextCursor).toBeTruthy();
    const page2 = await catalogService.list({ size: 2, cursor: page.nextCursor! });
    expect(page2.items.length).toBe(2);
  });

  it('filters by category and price', async () => {
    await catalogService.create(sample);
    await catalogService.create(createProductSchema.parse({ ...sample, sku: 'OTHER-1', category: 'Other', price: 5 }));
    const cheap = await catalogService.list({ category: 'Other', maxPrice: 10 });
    expect(cheap.items.length).toBe(1);
    expect(cheap.items[0].sku).toBe('OTHER-1');
  });

  it('updates and deletes', async () => {
    const created = await catalogService.create(sample);
    const updated = await catalogService.update(created.id, { price: 99.9 });
    expect(updated?.price).toBe(99.9);
    const deleted = await catalogService.remove(created.id);
    expect(deleted).toBe(true);
    const after = await catalogService.getById(created.id);
    expect(after).toBeNull();
  });
});
