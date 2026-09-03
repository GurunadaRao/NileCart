import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

let pool: pg.Pool | null = null;
let dbHealthy = false;

const memProducts = new Map<string, any>();
const memBySku = new Map<string, string>();
const memCategories = new Map<string, any>();

export function getPool(): pg.Pool | null {
  if (pool) return pool;
  try {
    pool = new Pool({
      connectionString: config.databaseUrl,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 3000,
    });
    pool.on('error', (e: Error) => {
      console.warn('[db] pool error', e.message);
      dbHealthy = false;
    });
    // Optimistically mark healthy; validate asynchronously. Queries that hit a
    // real error flip this flag back to false and fall back to memory.
    dbHealthy = true;
    pool.query('SELECT 1').then(() => {
      console.log('[db] connected');
    }).catch((e: Error) => {
      console.warn('[db] connect failed, using memory fallback:', e.message);
      dbHealthy = false;
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[db] init failed', msg);
    pool = null;
    dbHealthy = false;
  }
  return pool;
}

export async function isDbReady(): Promise<boolean> {
  if (!dbHealthy) return false;
  const p = getPool();
  if (!p) return false;
  try {
    await p.query('SELECT 1');
    return true;
  } catch {
    dbHealthy = false;
    return false;
  }
}

export interface ProductRow {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  category_path: string;
  brand: string;
  price: number;
  currency: string;
  rating: number;
  review_count: number;
  in_stock: boolean;
  stock_qty: number;
  attributes: any;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export async function findProductById(id: string): Promise<ProductRow | null> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query('SELECT * FROM products WHERE id = $1', [id]);
      return r.rows[0] || null;
    } catch (e: unknown) { dbHealthy = false; }
  }
  return memProducts.get(id) || null;
}

export async function findProductBySku(sku: string): Promise<ProductRow | null> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query('SELECT * FROM products WHERE sku = $1', [sku]);
      return r.rows[0] || null;
    } catch (e: unknown) { dbHealthy = false; }
  }
  const id = memBySku.get(sku);
  if (!id) return null;
  return memProducts.get(id) || null;
}

export async function listProducts(opts: {
  limit: number;
  cursor?: string;
  category?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  search?: string;
}): Promise<{ items: ProductRow[]; nextCursor: string | null }> {
  const p = getPool();
  let rows: ProductRow[] = [];
  if (p && dbHealthy) {
    try {
      const where: string[] = [];
      const params: any[] = [];
      let i = 1;
      if (opts.category) { where.push(`category = $${i++}`); params.push(opts.category); }
      if (opts.brand) { where.push(`brand = $${i++}`); params.push(opts.brand); }
      if (opts.minPrice !== undefined) { where.push(`price >= $${i++}`); params.push(opts.minPrice); }
      if (opts.maxPrice !== undefined) { where.push(`price <= $${i++}`); params.push(opts.maxPrice); }
      if (opts.inStock !== undefined) { where.push(`in_stock = $${i++}`); params.push(opts.inStock); }
      if (opts.search) { where.push(`(name ILIKE $${i} OR description ILIKE $${i})`); params.push(`%${opts.search}%`); i++; }
      if (opts.cursor) { where.push(`id > $${i++}`); params.push(opts.cursor); }
      const sql = `SELECT * FROM products ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id ASC LIMIT $${i}`;
      params.push(opts.limit + 1);
      const r = await p.query(sql, params);
      rows = r.rows;
    } catch (e: unknown) { dbHealthy = false; }
  }
  if (rows.length === 0) {
    // memory fallback
    rows = Array.from(memProducts.values());
    if (opts.category) rows = rows.filter((r) => r.category === opts.category);
    if (opts.brand) rows = rows.filter((r) => r.brand === opts.brand);
    if (opts.inStock !== undefined) rows = rows.filter((r) => r.in_stock === opts.inStock);
    if (opts.minPrice !== undefined) rows = rows.filter((r) => r.price >= opts.minPrice!);
    if (opts.maxPrice !== undefined) rows = rows.filter((r) => r.price <= opts.maxPrice!);
    if (opts.search) {
      const s = opts.search.toLowerCase();
      rows = rows.filter((r) => r.name.toLowerCase().includes(s) || r.description.toLowerCase().includes(s));
    }
    if (opts.cursor) rows = rows.filter((r) => r.id > opts.cursor!);
    rows.sort((a, b) => a.id.localeCompare(b.id));
  }
  const hasMore = rows.length > opts.limit;
  const items = hasMore ? rows.slice(0, opts.limit) : rows;
  const nextCursor = hasMore ? items[items.length - 1].id : null;
  return { items, nextCursor };
}

export async function insertProduct(row: any): Promise<ProductRow> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query(
        `INSERT INTO products (id, sku, name, description, category, category_path, brand, price, currency, rating, review_count, in_stock, stock_qty, attributes, tags)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
        [row.id, row.sku, row.name, row.description, row.category, row.categoryPath, row.brand, row.price, row.currency, row.rating, row.reviewCount, row.inStock, row.stockQty, JSON.stringify(row.attributes), row.tags]
      );
      return r.rows[0];
    } catch (e: any) {
      if (e.code === '23505') throw Object.assign(new Error('SKU already exists'), { statusCode: 409 });
      console.warn('[db] insertProduct PG failed, falling back to memory:', e.message);
      dbHealthy = false;
    }
  }
  if (memBySku.has(row.sku)) throw Object.assign(new Error('SKU already exists'), { statusCode: 409 });
  const product: ProductRow = {
    id: row.id,
    sku: row.sku,
    name: row.name,
    description: row.description,
    category: row.category,
    category_path: row.categoryPath,
    brand: row.brand,
    price: row.price,
    currency: row.currency,
    rating: row.rating,
    review_count: row.reviewCount,
    in_stock: row.inStock,
    stock_qty: row.stockQty,
    attributes: row.attributes,
    tags: row.tags,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  memProducts.set(row.id, product);
  memBySku.set(row.sku, row.id);
  return product;
}

export async function updateProduct(id: string, patch: Partial<ProductRow>): Promise<ProductRow | null> {
  const existing = await findProductById(id);
  if (!existing) return null;
  const merged = { ...existing, ...patch, updated_at: new Date().toISOString() };
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query(
        `UPDATE products SET name=$2, description=$3, category=$4, category_path=$5, brand=$6, price=$7, currency=$8, rating=$9, review_count=$10, in_stock=$11, stock_qty=$12, attributes=$13, tags=$14, updated_at=NOW() WHERE id=$1 RETURNING *`,
        [id, merged.name, merged.description, merged.category, merged.category_path, merged.brand, merged.price, merged.currency, merged.rating, merged.review_count, merged.in_stock, merged.stock_qty, JSON.stringify(merged.attributes), merged.tags]
      );
      return r.rows[0];
    } catch (e: unknown) { dbHealthy = false; }
  }
  memProducts.set(id, merged);
  return merged;
}

export async function deleteProduct(id: string): Promise<boolean> {
  const existing = await findProductById(id);
  if (!existing) return false;
  const p = getPool();
  if (p && dbHealthy) {
    try {
      await p.query('DELETE FROM products WHERE id = $1', [id]);
      return true;
    } catch (e: unknown) { dbHealthy = false; }
  }
  memProducts.delete(id);
  memBySku.delete(existing.sku);
  return true;
}

export async function upsertCategory(cat: { id: string; name: string; parentId: string | null; path: string }): Promise<void> {
  memCategories.set(cat.id, cat);
  const p = getPool();
  if (p && dbHealthy) {
    try {
      await p.query(
        `INSERT INTO categories (id, name, parent_id, path) VALUES ($1,$2,$3,$4)
         ON CONFLICT (id) DO UPDATE SET name=$2, parent_id=$3, path=$4`,
        [cat.id, cat.name, cat.parentId, cat.path]
      );
    } catch (e: unknown) { dbHealthy = false; }
  }
}

export async function listCategories(): Promise<any[]> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query('SELECT * FROM categories ORDER BY path');
      return r.rows;
    } catch (e: unknown) { dbHealthy = false; }
  }
  return Array.from(memCategories.values());
}

export async function countProducts(): Promise<number> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query('SELECT COUNT(*)::int AS c FROM products');
      return r.rows[0].c;
    } catch (e: unknown) { dbHealthy = false; }
  }
  return memProducts.size;
}

export function __clearMem() {
  memProducts.clear();
  memBySku.clear();
  memCategories.clear();
  dbHealthy = false;
  pool = null;
}
