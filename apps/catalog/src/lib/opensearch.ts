import { Client } from '@opensearch-project/opensearch';
import { config, OPENSEARCH_MAPPING } from '../config.js';

let client: Client | null = null;
let healthy = false;

export function getClient(): Client | null {
  if (client) return client;
  try {
    client = new Client({ node: config.opensearchUrl });
    healthy = true;
    client.ping().then(() => {
      console.log('[opensearch] connected');
    }).catch((e: Error) => {
      console.warn('[opensearch] connect failed, search disabled:', e.message);
      healthy = false;
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[opensearch] init failed', msg);
    client = null;
    healthy = false;
  }
  return client;
}

export async function isOsReady(): Promise<boolean> {
  const c = getClient();
  if (!c) return false;
  try {
    await c.ping();
    healthy = true;
    return true;
  } catch {
    healthy = false;
    return false;
  }
}

export async function indexExists(): Promise<boolean> {
  const c = getClient();
  if (!c || !healthy) return false;
  try {
    const res = await c.indices.exists({ index: config.opensearchIndex });
    return res.body === true;
  } catch {
    healthy = false;
    return false;
  }
}

export async function createIndex(): Promise<void> {
  const c = getClient();
  if (!c || !healthy) return;
  try {
    const exists = await c.indices.exists({ index: config.opensearchIndex });
    if (exists) {
      // Recreate so the explicit (keyword) mapping is always applied and we
      // never end up with a dynamically-mapped index.
      await c.indices.delete({ index: config.opensearchIndex });
    }
    await c.indices.create({
      index: config.opensearchIndex,
      body: OPENSEARCH_MAPPING,
    });
    console.log(`[opensearch] ensured index ${config.opensearchIndex} (mapping applied)`);
  } catch (e: any) {
    console.warn('[opensearch] createIndex failed:', e.message);
    healthy = false;
  }
}

export async function indexProduct(doc: any): Promise<void> {
  const c = getClient();
  if (!c || !healthy) return;
  try {
    await c.index({
      index: config.opensearchIndex,
      id: doc.id,
      body: doc,
      refresh: true,
    });
  } catch (e: any) {
    console.warn('[opensearch] indexProduct failed:', e.message);
    healthy = false;
  }
}

export async function deleteIndexedProduct(id: string): Promise<void> {
  const c = getClient();
  if (!c || !healthy) return;
  try {
    await c.delete({ index: config.opensearchIndex, id, refresh: true });
  } catch (e: any) {
    console.warn('[opensearch] deleteIndexedProduct failed:', e.message);
  }
}

export interface SearchResult {
  items: any[];
  total: number;
  facets: {
    category: Record<string, number>;
    brand: Record<string, number>;
    priceRanges: Record<string, number>;
  };
  nextCursor: string | null;
}

const PRICE_BUCKETS = [
  { key: '0-25', from: 0, to: 25 },
  { key: '25-50', from: 25, to: 50 },
  { key: '50-100', from: 50, to: 100 },
  { key: '100-250', from: 100, to: 250 },
  { key: '250-500', from: 250, to: 500 },
  { key: '500+', from: 500, to: undefined },
];

export async function searchProducts(params: {
  q?: string;
  category?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  cursor?: string;
  size?: number;
}): Promise<SearchResult> {
  const c = getClient();
  if (!c || !healthy) {
    // fallback: empty (should use PG list)
    return { items: [], total: 0, facets: { category: {}, brand: {}, priceRanges: {} }, nextCursor: null };
  }
  const must: any[] = [];
  const filter: any[] = [];
  if (params.q) {
    must.push({
      multi_match: {
        query: params.q,
        fields: ['name^3', 'description', 'brand^2', 'tags'],
        fuzziness: 'AUTO',
      },
    });
  } else {
    must.push({ match_all: {} });
  }
  if (params.category) filter.push({ term: { category: params.category } });
  if (params.brand) filter.push({ term: { brand: params.brand } });
  if (params.minPrice !== undefined || params.maxPrice !== undefined) {
    const range: any = {};
    if (params.minPrice !== undefined) range.gte = params.minPrice;
    if (params.maxPrice !== undefined) range.lte = params.maxPrice;
    filter.push({ range: { price: range } });
  }
  if (params.inStock !== undefined) filter.push({ term: { inStock: params.inStock } });

  const aggs: any = {
    categories: { terms: { field: 'category', size: 50 } },
    brands: { terms: { field: 'brand', size: 50 } },
    price_histogram: {
      histogram: { field: 'price', interval: 50, min_doc_count: 1 },
    },
  };

  try {
    const body: any = {
      query: { bool: { must, filter } },
      size: params.size || 20,
      aggs,
      sort: [{ _score: 'desc' }, { id: 'asc' }],
    };
    if (params.cursor) {
      // search_after by id (tie-breaker)
      body.search_after = [params.cursor];
    }
    const res = await c.search({ index: config.opensearchIndex, body });
    const hits = (res.body.hits.hits || []) as any[];
    const items = hits.map((h: any) => h._source);
    const total = (res.body.hits.total as any)?.value ?? items.length;
    const facets: SearchResult['facets'] = {
      category: {},
      brand: {},
      priceRanges: {},
    };
    if (res.body.aggregations?.categories?.buckets) {
      for (const b of res.body.aggregations.categories.buckets) facets.category[b.key] = b.doc_count;
    }
    if (res.body.aggregations?.brands?.buckets) {
      for (const b of res.body.aggregations.brands.buckets) facets.brand[b.key] = b.doc_count;
    }
    if (res.body.aggregations?.price_histogram?.buckets) {
      for (const b of res.body.aggregations.price_histogram.buckets) {
        const key = b.key_as_string || String(b.key);
        facets.priceRanges[key] = b.doc_count;
      }
    }
    const nextCursor = items.length > 0 ? items[items.length - 1].id : null;
    return { items, total, facets, nextCursor };
  } catch (e: any) {
    console.warn('[opensearch] search failed:', e.message);
    healthy = false;
    return { items: [], total: 0, facets: { category: {}, brand: {}, priceRanges: {} }, nextCursor: null };
  }
}

export function __setUnhealthy() { healthy = false; }
