export interface Stock {
  sku: string
  available: number
  reserved: number
  version: number
  updated_at: string
}

const BASE = '/api/v1/inventory'

async function json(res: Response) {
  const text = await res.text()
  const body = text ? JSON.parse(text) : null
  if (!res.ok) throw new Error(body?.error || 'Request failed')
  return body
}

export async function listStock(): Promise<Stock[]> {
  const res = await fetch(BASE, { credentials: 'include' })
  const data = await json(res)
  return data.stocks
}

export async function upsertStock(sku: string, available: number): Promise<Stock> {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ sku, available }),
  })
  const data = await json(res)
  return data.stock
}

export async function reserve(sku: string, quantity: number, orderId?: string) {
  const res = await fetch(`${BASE}/${encodeURIComponent(sku)}/reserve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ quantity, orderId }),
  })
  return json(res)
}

export async function commit(sku: string, reservationId: string) {
  const res = await fetch(`${BASE}/${encodeURIComponent(sku)}/commit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ reservationId }),
  })
  return json(res)
}

export async function release(sku: string, reservationId: string) {
  const res = await fetch(`${BASE}/${encodeURIComponent(sku)}/release`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify({ reservationId }),
  })
  return json(res)
}
