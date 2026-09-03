import type { Product } from './api';

function formatPrice(p: Product): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: p.currency || 'USD',
  }).format(p.price);
}

export function ProductDetail({ product, onClose }: { product: Product; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>×</button>
        <div className="modal-header">
          <span className="product-brand">{product.brand}</span>
          <h2>{product.name}</h2>
          <span className="product-sku">{product.sku}</span>
        </div>
        <div className="modal-price-row">
          <span className="product-price-lg">{formatPrice(product)}</span>
          <span className={`stock ${product.inStock ? 'in' : 'out'}`}>
            {product.inStock ? `In stock (${product.stockQty})` : 'Out of stock'}
          </span>
        </div>
        <p className="modal-desc">{product.description}</p>
        {product.attributes && Object.keys(product.attributes).length > 0 && (
          <div className="specs">
            <h4>Specifications</h4>
            <ul>
              {Object.entries(product.attributes).map(([k, v]) => (
                <li key={k}><span>{k}</span><span>{Array.isArray(v) ? v.join(', ') : String(v)}</span></li>
              ))}
            </ul>
          </div>
        )}
        <div className="product-tags">
          {product.tags.map((t) => (
            <span key={t} className="tag">{t}</span>
          ))}
        </div>
        <div className="modal-rating">★ {product.rating.toFixed(1)} · {product.reviewCount} reviews</div>
      </div>
    </div>
  );
}
