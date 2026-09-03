import { config } from '../config.js';

export interface ResolvedProduct {
  sku: string;
  name: string;
  price: number;
  currency: string;
  attributes?: Record<string, any>;
  image?: string;
}

/**
 * Resolve product details from the Catalog service (source of truth for price/name).
 * Returns null when the catalog is unreachable so callers can fall back to
 * client-supplied values (FR-CAT-011: price validated against source of truth).
 */
export async function resolveProduct(sku: string): Promise<ResolvedProduct | null> {
  try {
    const res = await fetch(`${config.catalogUrl}/api/v1/catalog/products/${encodeURIComponent(sku)}`, {
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const p = data.product;
    if (!p) return null;
    return {
      sku: p.sku,
      name: p.name,
      price: Number(p.price),
      currency: p.currency || 'USD',
      attributes: p.attributes,
      image: p.image,
    };
  } catch {
    return null;
  }
}
