const API = '/api/v1/catalog';

export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  categoryPath: string;
  brand: string;
  price: number;
  currency: string;
  rating: number;
  reviewCount: number;
  inStock: boolean;
  stockQty: number;
  attributes: Record<string, any>;
  tags: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface Facets {
  category: Record<string, number>;
  brand: Record<string, number>;
  priceRanges: Record<string, number>;
}

export interface SearchResponse {
  source: 'opensearch' | 'postgres';
  items: Product[];
  total?: number;
  facets?: Facets;
  nextCursor: string | null;
}

export interface SearchParams {
  q?: string;
  category?: string;
  brand?: string;
  minPrice?: number;
  maxPrice?: number;
  inStock?: boolean;
  cursor?: string;
  size?: number;
}

export async function searchProducts(params: SearchParams = {}): Promise<SearchResponse> {
  const qs = new URLSearchParams();
  if (params.q) qs.set('q', params.q);
  if (params.category) qs.set('category', params.category);
  if (params.brand) qs.set('brand', params.brand);
  if (params.minPrice !== undefined) qs.set('minPrice', String(params.minPrice));
  if (params.maxPrice !== undefined) qs.set('maxPrice', String(params.maxPrice));
  if (params.inStock !== undefined) qs.set('inStock', String(params.inStock));
  if (params.cursor) qs.set('cursor', params.cursor);
  qs.set('size', String(params.size || 24));

  const res = await fetch(`${API}/products?${qs.toString()}`);
  if (!res.ok) throw new Error('Search failed');
  return res.json();
}

export async function getProduct(id: string): Promise<Product> {
  const res = await fetch(`${API}/products/${id}`);
  if (!res.ok) throw new Error('Product not found');
  const data = await res.json();
  return data.product;
}

export interface CreateProductInput {
  sku: string;
  name: string;
  description?: string;
  category: string;
  categoryPath?: string;
  brand: string;
  price: number;
  currency?: string;
  rating?: number;
  reviewCount?: number;
  inStock?: boolean;
  stockQty?: number;
  attributes?: Record<string, any>;
  tags?: string[];
}

export async function createProduct(input: CreateProductInput): Promise<Product> {
  const res = await fetch(`${API}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Create failed');
  return data.product;
}
