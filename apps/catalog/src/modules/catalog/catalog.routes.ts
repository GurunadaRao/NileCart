import type { FastifyInstance } from 'fastify';
import {
  createProductSchema,
  updateProductSchema,
  searchQuerySchema,
} from './catalog.schema.js';
import { catalogService } from './catalog.service.js';
import { isDbReady } from '../../lib/db.js';
import { isOsReady, searchProducts } from '../../lib/opensearch.js';

const CATEGORIES = [
  { id: 'electronics', name: 'Electronics', parentId: null, path: 'Electronics' },
  { id: 'computers', name: 'Computers', parentId: 'electronics', path: 'Electronics>Computers' },
  { id: 'home', name: 'Home', parentId: null, path: 'Home' },
  { id: 'apparel', name: 'Apparel', parentId: null, path: 'Apparel' },
  { id: 'books', name: 'Books', parentId: null, path: 'Books' },
  { id: 'toys', name: 'Toys', parentId: null, path: 'Toys' },
  { id: 'grocery', name: 'Grocery', parentId: null, path: 'Grocery' },
  { id: 'sports', name: 'Sports', parentId: null, path: 'Sports' },
  { id: 'beauty', name: 'Beauty', parentId: null, path: 'Beauty' },
];

export async function catalogRoutes(app: FastifyInstance) {
  app.get('/health', async () => ({
    status: 'ok',
    db: await isDbReady(),
    opensearch: await isOsReady(),
  }));

  app.get('/categories', async () => {
    const cats = await catalogService.ensureCategories(CATEGORIES);
    return { categories: cats };
  });

  app.post('/products', async (req, reply) => {
    const parsed = createProductSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    try {
      const product = await catalogService.create(parsed.data);
      return reply.code(201).send({ product });
    } catch (e: any) {
      if (e.statusCode === 409) return reply.code(409).send({ error: 'sku_exists' });
      throw e;
    }
  });

  app.get('/products/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const product = await catalogService.getById(id);
    if (!product) return reply.code(404).send({ error: 'not_found' });
    return { product };
  });

  app.patch('/products/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = updateProductSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const updated = await catalogService.update(id, parsed.data);
    if (!updated) return reply.code(404).send({ error: 'not_found' });
    return { product: updated };
  });

  app.delete('/products/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const ok = await catalogService.remove(id);
    if (!ok) return reply.code(404).send({ error: 'not_found' });
    return reply.code(204).send();
  });

  // Read-model search backed by OpenSearch; falls back to PG list when OS is down.
  app.get('/products', async (req, reply) => {
    const parsed = searchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const { q, category, brand, minPrice, maxPrice, inStock, cursor, size } = parsed.data;
    const osReady = await isOsReady();
    if (osReady) {
      const res = await searchProducts({ q, category, brand, minPrice, maxPrice, inStock, cursor, size });
      return {
        source: 'opensearch',
        items: res.items,
        total: res.total,
        facets: res.facets,
        nextCursor: res.nextCursor,
      };
    }
    const res = await catalogService.list({ cursor, category, brand, minPrice, maxPrice, inStock, search: q, size });
    return { source: 'postgres', items: res.items, nextCursor: res.nextCursor, size: res.size };
  });

  app.get('/search', async (req, reply) => {
    const parsed = searchQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'validation_error', details: parsed.error.flatten() });
    }
    const { q, category, brand, minPrice, maxPrice, inStock, cursor, size } = parsed.data;
    const res = await searchProducts({ q, category, brand, minPrice, maxPrice, inStock, cursor, size });
    return res;
  });
}
