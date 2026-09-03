import { useEffect, useState, useCallback } from 'react'
import { useAuth } from '../auth'
import * as api from './api'
import type { Order } from './api'

export function OrderPage() {
  const { user } = useAuth()
  const userId = user?.id

  const [sku, setSku] = useState('SKU-DEMO')
  const [qty, setQty] = useState(2)
  const [price, setPrice] = useState(10)
  const [idempotencyKey, setIdempotencyKey] = useState('')
  const [orders, setOrders] = useState<Order[]>([])
  const [error, setError] = useState('')
  const [log, setLog] = useState<string[]>([])

  const pushLog = (m: string) => setLog((l) => [m, ...l].slice(0, 12))

  const refresh = useCallback(async () => {
    try {
      setOrders(await api.listOrders(userId))
    } catch (e: any) {
      setError(e.message)
    }
  }, [userId])

  useEffect(() => {
    refresh()
  }, [refresh])

  const handleCreate = async () => {
    setError('')
    const key = idempotencyKey.trim() || undefined
    if (key) {
      pushLog(`Creating order (idempotency ${key})...`)
    } else {
      pushLog(`Creating order (${sku} x${qty})...`)
    }
    try {
      const res = await api.createOrder(
        userId,
        [{ sku, quantity: qty, unitPrice: price }],
        key,
      )
      const id = res.order.id
      pushLog(`Order ${id.slice(0, 8)} created (${res.order.status}); polling...`)
      // Poll until the saga reaches a terminal state.
      let status = res.order.status
      for (let i = 0; i < 60; i++) {
        const o = await api.getOrder(id, userId)
        status = o.order.status
        if (status === 'CONFIRMED' || status === 'FAILED') break
        await new Promise((x) => setTimeout(x, 150))
      }
      pushLog(`Order ${id.slice(0, 8)} final status: ${status}`)
      await refresh()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const statusClass = (s: string) =>
    s === 'CONFIRMED' ? 'ok' : s === 'FAILED' ? 'bad' : 'pending'

  return (
    <div className="order-page">
      <div className="order-controls">
        <h3>Place Order</h3>
        <div className="inv-row">
          <input placeholder="SKU" value={sku} onChange={(e) => setSku(e.target.value)} />
          <input type="number" placeholder="qty" value={qty} onChange={(e) => setQty(+e.target.value)} />
          <input type="number" placeholder="unitPrice" value={price} onChange={(e) => setPrice(+e.target.value)} />
        </div>
        <div className="inv-row">
          <input
            placeholder="idempotencyKey (optional)"
            value={idempotencyKey}
            onChange={(e) => setIdempotencyKey(e.target.value)}
            style={{ flex: 2 }}
          />
          <button className="btn" onClick={handleCreate}>Create Order</button>
        </div>
        {error && <div className="error">{error}</div>}
        <h4>Event Log</h4>
        <ul className="inv-log">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
          {log.length === 0 && (
            <li className="empty">Create an order to watch the saga (reserve → charge → confirm).</li>
          )}
        </ul>
      </div>

      <div className="order-table">
        <h3>My Orders</h3>
        <table>
          <thead>
            <tr><th>ID</th><th>Total</th><th>Status</th><th>Created</th></tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="mono">{o.id.slice(0, 8)}</td>
                <td>{o.total_amount} {o.currency}</td>
                <td className={`status ${statusClass(o.status)}`}>{o.status}</td>
                <td className="mono">{o.created_at?.slice(0, 19)?.replace('T', ' ')}</td>
              </tr>
            ))}
            {orders.length === 0 && (
              <tr><td colSpan={4} className="empty">No orders yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
