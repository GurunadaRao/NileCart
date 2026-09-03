export interface CartItem {
  sku: string
  name: string
  price: number
  currency: string
  quantity: number
  attributes?: Record<string, any>
  image?: string
  addedAt: string
}

export interface Cart {
  id: string
  ownerId: string
  items: CartItem[]
  createdAt: string
  updatedAt: string
}

export interface CartTotals {
  itemCount: number
  subtotal: number
  currency: string
}

export interface CartResponse {
  cart: Cart
  totals: CartTotals
}

const BASE = '/api/v1/cart'

function authHeaders(userId?: string): Record<string, string> {
  const h: Record<string, string> = {}
  if (userId) h['x-user-id'] = userId
  return h
}

export async function getCart(userId?: string, signal?: AbortSignal): Promise<CartResponse> {
  const res = await fetch(BASE, { headers: authHeaders(userId), credentials: 'include', signal })
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to load cart')
  return res.json()
}

export async function addItem(
  sku: string,
  quantity: number,
  name: string,
  price: number,
  userId?: string,
): Promise<CartResponse> {
  const res = await fetch(`${BASE}/items`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders(userId) },
    credentials: 'include',
    body: JSON.stringify({ sku, quantity, name, price, currency: 'USD' }),
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to add item')
  return res.json()
}

export async function updateItem(sku: string, quantity: number, userId?: string): Promise<CartResponse> {
  const res = await fetch(`${BASE}/items/${encodeURIComponent(sku)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...authHeaders(userId) },
    credentials: 'include',
    body: JSON.stringify({ quantity }),
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to update item')
  return res.json()
}

export async function removeItem(sku: string, userId?: string): Promise<CartResponse> {
  const res = await fetch(`${BASE}/items/${encodeURIComponent(sku)}`, {
    method: 'DELETE',
    headers: authHeaders(userId),
    credentials: 'include',
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to remove item')
  return res.json()
}

export async function clearCart(userId?: string): Promise<void> {
  const res = await fetch(BASE, {
    method: 'DELETE',
    headers: authHeaders(userId),
    credentials: 'include',
  })
  if (!res.ok && res.status !== 204) throw new Error('Failed to clear cart')
}

export async function mergeCart(guestCartId: string, userId: string): Promise<CartResponse> {
  const res = await fetch(`${BASE}/merge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-user-id': userId },
    credentials: 'include',
    body: JSON.stringify({ guestCartId }),
  })
  if (!res.ok) throw new Error((await res.json()).error || 'Failed to merge cart')
  return res.json()
}
