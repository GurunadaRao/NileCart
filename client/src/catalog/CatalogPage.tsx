import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  searchProducts,
  type Facets,
  type Product,
  type SearchParams,
} from './api';
import { ProductCard } from './ProductCard';
import { ProductDetail } from './ProductDetail';

export function CatalogPage() {
  const [items, setItems] = useState<Product[]>([]);
  const [facets, setFacets] = useState<Facets | null>(null);
  const [source, setSource] = useState<string>('');
  const [total, setTotal] = useState<number | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [q, setQ] = useState('');
  const [category, setCategory] = useState<string | undefined>();
  const [brand, setBrand] = useState<string | undefined>();
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);

  // Whenever filters change we reset pagination and do a fresh query.
  const [filterVersion, setFilterVersion] = useState(0);

  const runSearch = useCallback(async (params: SearchParams, append: boolean) => {
    setLoading(true);
    setError('');
    try {
      const res = await searchProducts(params);
      setItems((prev) => (append ? [...prev, ...res.items] : res.items));
      if (res.facets) setFacets(res.facets);
      setSource(res.source);
      setTotal(res.total ?? null);
      setCursor(res.nextCursor);
    } catch (e: any) {
      setError(e.message || 'Search failed');
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial load + filter changes
  useEffect(() => {
    const params: SearchParams = { q, category, brand, inStock: inStockOnly || undefined, size: 24 };
    runSearch(params, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, category, brand, inStockOnly, filterVersion, runSearch]);

  const loadMore = useCallback(() => {
    if (!cursor) return;
    runSearch({ q, category, brand, inStock: inStockOnly || undefined, cursor, size: 24 }, true);
  }, [cursor, q, category, brand, inStockOnly, runSearch]);

  const resetFilters = () => {
    setQ('');
    setCategory(undefined);
    setBrand(undefined);
    setInStockOnly(false);
    setFilterVersion((v) => v + 1);
  };

  const facetEntries = useMemo(() => {
    const toArr = (obj?: Record<string, number>) =>
      Object.entries(obj || {}).sort((a, b) => b[1] - a[1]);
    return {
      category: toArr(facets?.category),
      brand: toArr(facets?.brand),
      price: toArr(facets?.priceRanges),
    };
  }, [facets]);

  return (
    <div className="catalog">
      <div className="catalog-controls">
        <input
          className="search-input"
          placeholder="Search products…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <label className="stock-toggle">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => setInStockOnly(e.target.checked)}
          />
          In stock only
        </label>
        <button className="btn" onClick={resetFilters}>Clear filters</button>
      </div>

      <div className="catalog-layout">
        <aside className="facets">
          <h3>Categories</h3>
          <ul>
            {facetEntries.category.map(([key, count]) => (
              <li key={key}>
                <button
                  className={`facet ${category === key ? 'active' : ''}`}
                  onClick={() => setCategory(category === key ? undefined : key)}
                >
                  <span>{key}</span><span className="count">{count}</span>
                </button>
              </li>
            ))}
          </ul>
          <h3>Brands</h3>
          <ul>
            {facetEntries.brand.map(([key, count]) => (
              <li key={key}>
                <button
                  className={`facet ${brand === key ? 'active' : ''}`}
                  onClick={() => setBrand(brand === key ? undefined : key)}
                >
                  <span>{key}</span><span className="count">{count}</span>
                </button>
              </li>
            ))}
          </ul>
          {facetEntries.price.length > 0 && (
            <>
              <h3>Price (USD)</h3>
              <ul>
                {facetEntries.price.map(([key, count]) => (
                  <li key={key} className="price-facet">{key}: {count}</li>
                ))}
              </ul>
            </>
          )}
        </aside>

        <section className="results">
          <div className="results-header">
            <span>
              {total !== null ? `${total} results` : `${items.length} shown`}
              {source && <span className="source-badge">via {source}</span>}
            </span>
          </div>
          {error && <div className="error">{error}</div>}
          {loading && items.length === 0 && <div className="loading">Loading…</div>}
          <div className="product-grid">
            {items.map((p) => (
              <ProductCard key={p.id} product={p} onSelect={setSelected} />
            ))}
          </div>
          {cursor && (
            <div className="load-more">
              <button className="btn" onClick={loadMore} disabled={loading}>
                {loading ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </section>
      </div>

      {selected && <ProductDetail product={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
