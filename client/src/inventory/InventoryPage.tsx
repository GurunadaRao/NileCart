import { useEffect, useState, useCallback } from 'react'
import * as api from './api'
import type { Stock } from './api'

export function InventoryPage() {
  const [stocks, setStocks] = useState<Stock[]>([])
  const [error, setError] = useState('')
  const [log, setLog] = useState<string[]>([])

  const [sku, setSku] = useState('SKU-DEMO')
  const [available, setAvailable] = useState(50)
  const [resSku, setResSku] = useState('SKU-DEMO')
  const [qty, setQty] = useState(2)
  const [reservationId, setReservationId] = useState('')
  const [commitSku, setCommitSku] = useState('SKU-DEMO')

  const pushLog = (m: string) => setLog((l) => [m, ...l].slice(0, 12))

  const refresh = useCallback(async () => {
    try {
      setStocks(await api.listStock())
    } catch (e: any) {
      setError(e.message)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const handleSeed = async () => {
    setError('')
    try {
      await api.upsertStock(sku, available)
      pushLog(`Seeded ${sku} -> ${available} available`)
      await refresh()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleReserve = async () => {
    setError('')
    try {
      const r = await api.reserve(resSku, qty)
      setReservationId(r.reservation.id)
      setCommitSku(resSku)
      pushLog(`Reserved ${qty} of ${resSku} -> reservation ${r.reservation.id.slice(0, 8)} (avail=${r.row.available}, reserved=${r.row.reserved})`)
      await refresh()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleCommit = async () => {
    setError('')
    try {
      const r = await api.commit(commitSku, reservationId)
      pushLog(`Committed ${commitSku} reservation ${reservationId.slice(0, 8)} (reserved=${r.row.reserved})`)
      await refresh()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleRelease = async () => {
    setError('')
    try {
      const r = await api.release(commitSku, reservationId)
      pushLog(`Released ${commitSku} reservation ${reservationId.slice(0, 8)} (avail=${r.row.available})`)
      await refresh()
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <div className="inventory-page">
      <div className="inv-controls">
        <h3>Stock Management</h3>
        <div className="inv-row">
          <input placeholder="SKU" value={sku} onChange={(e) => setSku(e.target.value)} />
          <input type="number" placeholder="available" value={available} onChange={(e) => setAvailable(+e.target.value)} />
          <button className="btn" onClick={handleSeed}>Seed / Update</button>
        </div>
        <div className="inv-row">
          <input placeholder="SKU" value={resSku} onChange={(e) => setResSku(e.target.value)} />
          <input type="number" placeholder="qty" value={qty} onChange={(e) => setQty(+e.target.value)} />
          <button className="btn" onClick={handleReserve}>Reserve</button>
        </div>
        <div className="inv-row">
          <input placeholder="reservationId" value={reservationId} onChange={(e) => setReservationId(e.target.value)} style={{ flex: 2 }} />
          <button className="btn" onClick={handleCommit}>Commit</button>
          <button className="btn-danger" onClick={handleRelease}>Release</button>
        </div>
        {error && <div className="error">{error}</div>}
        <h4>Event Log</h4>
        <ul className="inv-log">
          {log.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
          {log.length === 0 && <li className="empty">Reserve → Commit/Release to see the two-phase flow.</li>}
        </ul>
      </div>

      <div className="inv-table">
        <h3>Current Stock</h3>
        <table>
          <thead>
            <tr><th>SKU</th><th>Available</th><th>Reserved</th><th>Version</th></tr>
          </thead>
          <tbody>
            {stocks.map((s) => (
              <tr key={s.sku}>
                <td className="mono">{s.sku}</td>
                <td>{s.available}</td>
                <td>{s.reserved}</td>
                <td className="mono">{s.version}</td>
              </tr>
            ))}
            {stocks.length === 0 && (
              <tr><td colSpan={4} className="empty">No stock. Seed a SKU to begin.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
