import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '../auth'
import * as cartApi from './api'
import type { CartItem } from './api'

interface CatalogProduct {
  sku: string
  name: string
  price: number
  currency: string
  image?: string
}

export function CartPage() {
  const { user } = useAuth()
  const userId = user?.id
  const [cart, setCart] = useState<cartApi.Cart | null>(null)
  const [totals, setTotals] = useState<cartApi.CartTotals | null>(null)
  const [products, setProducts] = useState<CatalogProduct[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const loadCart = useCallback(async () => {
    try {
      const data = await cartApi.getCart(userId)
      setCart(data.cart)
      setTotals(data.totals)
    } catch (e: any) {
      setError(e.message)
    }
  }, [userId])

  const loadProducts = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/catalog/products?limit=20')
      if (res.ok) {
        const data = await res.json()
        setProducts((data.products || []).slice(0, 12))
      }
    } catch {
      /* catalog optional */
    }
  }, [])

  useEffect(() => {
    loadCart()
    loadProducts()
  }, [loadCart, loadProducts])

  const handleAdd = async (p: CatalogProduct) => {
    setBusy(true)
    setError('')
    try {
      const data = await cartApi.addItem(p.sku, 1, p.name, p.price, userId)
      setCart(data.cart)
      setTotals(data.totals)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const handleQty = async (sku: string, quantity: number) => {
    if (quantity < 1) return
    setError('')
    try {
      const data = await cartApi.updateItem(sku, quantity, userId)
      setCart(data.cart)
      setTotals(data.totals)
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleRemove = async (sku: string) => {
    setError('')
    try {
      const data = await cartApi.removeItem(sku, userId)
      setCart(data.cart)
      setTotals(data.totals)
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleClear = async () => {
    setError('')
    try {
      await cartApi.clearCart(userId)
      setCart((c) => (c ? { ...c, items: [] } : c))
      setTotals({ itemCount: 0, subtotal: 0, currency: 'USD' })
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <div className="cart-page">
      <div className="cart-panel">
        <div className="cart-header">
          <h2>Your Cart</h2>
          <span className="cart-identity">{userId ? `user:${userId.slice(0, 8)}` : 'guest (cookie)'}</span>
        </div>
        {error && <div className="error">{error}</div>}
        {!cart || cart.items.length === 0 ? (
          <p className="empty">Your cart is empty. Add products from the right →</p>
        ) : (
          <ul className="cart-items">
            {cart.items.map((item: CartItem) => (
              <li key={item.sku} className="cart-item">
                <div className="ci-main">
                  <span className="ci-name">{item.name}</span>
                  <span className="ci-sku">{item.sku}</span>
                </div>
                <div className="ci-controls">
                  <button onClick={() => handleQty(item.sku, item.quantity - 1)} disabled={item.quantity <= 1}>−</button>
                  <span className="ci-qty">{item.quantity}</span>
                  <button onClick={() => handleQty(item.sku, item.quantity + 1)}>+</button>
                  <span className="ci-price">${(item.price * item.quantity).toFixed(2)}</span>
                  <button className="ci-remove" onClick={() => handleRemove(item.sku)}>✕</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {totals && cart && cart.items.length > 0 && (
          <div className="cart-footer">
            <div className="cart-subtotal">
              <span>Subtotal ({totals.itemCount} items)</span>
              <strong>${totals.subtotal.toFixed(2)} {totals.currency}</strong>
            </div>
            <button className="btn-danger" onClick={handleClear} disabled={busy}>Clear cart</button>
          </div>
        )}
      </div>

      <div className="cart-products">
        <h3>Products</h3>
        <div className="product-grid">
          {products.map((p) => (
            <div key={p.sku} className="product-card">
              <div className="pc-name">{p.name}</div>
              <div className="pc-price">${(p.price ?? 0).toFixed(2)} {p.currency}</div>
              <button className="btn" disabled={busy} onClick={() => handleAdd(p)}>Add to cart</button>
            </div>
          ))}
          {products.length === 0 && <p className="empty">Catalog unavailable.</p>}
        </div>
      </div>
    </div>
  )
}
