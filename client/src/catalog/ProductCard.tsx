import type { Product } from './api';

function formatPrice(p: Product): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: p.currency || 'USD',
  }).format(p.price);
}

export function ProductCard({ product, onSelect }: { product: Product; onSelect: (p: Product) => void }) {
  return (
    <div className="product-card" onClick={() => onSelect(product)} role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onSelect(product); }}>
      <div className="product-media">
        <span className="product-emoji">{(product.category || '📦').slice(0, 2)}</span>
      </div>
      <div className="product-body">
        <div className="product-brand">{product.brand}</div>
        <div className="product-name">{product.name}</div>
        <div className="product-meta">
          <span className="product-price">{formatPrice(product)}</span>
          <span className="product-rating">★ {product.rating.toFixed(1)} ({product.reviewCount})</span>
        </div>
        <div className="product-tags">
          {product.tags.slice(0, 3).map((t) => (
            <span key={t} className="tag">{t}</span>
          ))}
        </div>
        <div className={`stock ${product.inStock ? 'in' : 'out'}`}>
          {product.inStock ? `In stock (${product.stockQty})` : 'Out of stock'}
        </div>
      </div>
    </div>
  );
}
