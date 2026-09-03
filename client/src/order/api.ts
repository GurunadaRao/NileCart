export interface OrderItem {
  sku: string
  quantity: number
  unitPrice: number
  currency: string
}

export interface Order {
  id: string
  userId: string
  idempotencyKey: string
  status: string
  total_amount: number
  currency: string
  created_at: string
  updated_at: string
}

const BASE = '/api/v1/orders'

function authHeaders(userId?: string): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (userId) h['x-user-id'] = userId
  return h
}

async function json(res: Response) {
  const text = await res.text()
  const body = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(body?.error || 'Request failed')
  return body
}

export async function createOrder(
  userId: string | undefined,
  items: { sku: string; quantity: number; unitPrice: number }[],
  idempotencyKey?: string,
) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: authHeaders(userId),
    credentials: 'include',
    body: JSON.stringify({ idempotencyKey, items }),
  })
  return json(res)
}

export async function getOrder(id: string, userId?: string) {
  const res = await fetch(`${BASE}/${id}`, {
    headers: authHeaders(userId),
    credentials: 'include',
  })
  return json(res)
}

export async function listOrders(userId?: string): Promise<Order[]> {
  const res = await fetch(BASE, { headers: authHeaders(userId), credentials: 'include' })
  const data = await json(res)
  return data.orders || []
}
