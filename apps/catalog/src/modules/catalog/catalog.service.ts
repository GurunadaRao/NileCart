import { randomUUID } from 'node:crypto';
import {
  findProductById,
  findProductBySku,
  listProducts,
  insertProduct,
  updateProduct,
  deleteProduct,
  countProducts,
  listCategories,
  upsertCategory,
} from '../../lib/db.js';
import { indexProduct, deleteIndexedProduct, createIndex } from '../../lib/opensearch.js';
import { publishEvent } from '../../lib/kafka.js';
import type { CreateProductInput, UpdateProductInput } from './catalog.schema.js';

export const catalogService = {
  async create(input: CreateProductInput) {
    const existing = await findProductBySku(input.sku);
    if (existing) {
      throw Object.assign(new Error('SKU already exists'), { statusCode: 409 });
    }
    const id = randomUUID();
    const row = await insertProduct({ ...input, id });
    const doc = toIndexedDoc(row);
    await indexProduct(doc);
    // Event backbone: notify downstream consumers (read-model sync, analytics, cache).
    await publishEvent('catalog.product.created', doc);
    return row;
  },

  async getById(id: string) {
    return findProductById(id);
  },

  async update(id: string, patch: UpdateProductInput) {
    const updated = await updateProduct(id, patch as any);
    if (updated) {
      const doc = toIndexedDoc(updated);
      await indexProduct(doc);
      await publishEvent('catalog.product.updated', doc);
    }
    return updated;
  },

  async remove(id: string) {
    const ok = await deleteProduct(id);
    if (ok) {
      await deleteIndexedProduct(id);
      await publishEvent('catalog.product.deleted', { id });
    }
    return ok;
  },

  async list(opts: {
    cursor?: string; category?: string; brand?: string;
    minPrice?: number; maxPrice?: number; inStock?: boolean; search?: string;
    size?: number;
  }) {
    const size = opts.size || 20;
    const { items, nextCursor } = await listProducts({
      limit: size,
      cursor: opts.cursor,
      category: opts.category,
      brand: opts.brand,
      minPrice: opts.minPrice,
      maxPrice: opts.maxPrice,
      inStock: opts.inStock,
      search: opts.search,
    });
    return { items, nextCursor, size };
  },

  async count() {
    return countProducts();
  },

  async ensureCategories(categories: { id: string; name: string; parentId: string | null; path: string }[]) {
    for (const c of categories) await upsertCategory(c);
    return listCategories();
  },

  async syncIndex() {
    await createIndex();
  },
};

export function toIndexedDoc(row: any) {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    category: row.category,
    categoryPath: row.category_path,
    brand: row.brand,
    price: Number(row.price),
    currency: row.currency,
    rating: Number(row.rating),
    reviewCount: row.review_count,
    inStock: row.in_stock,
    stockQty: row.stock_qty,
    attributes: row.attributes,
    tags: row.tags,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
