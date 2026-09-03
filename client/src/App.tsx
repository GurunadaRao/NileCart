import { useState } from 'react'
import { AuthProvider, useAuth } from './auth'
import { CatalogPage } from './catalog'
import { CartPage } from './cart'
import { InventoryPage } from './inventory'
import { OrderPage } from './order'
import './App.css'

function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isRegister, setIsRegister] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login, register } = useAuth()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      if (isRegister) {
        await register(email, password)
      } else {
        await login(email, password)
      }
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-form">
      <h1>NileCaer</h1>
      <p className="subtitle">Distributed E-Commerce Platform</p>
      <form onSubmit={handleSubmit}>
        <h2>{isRegister ? 'Create Account' : 'Sign In'}</h2>
        {error && <div className="error">{error}</div>}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="you@example.com"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            placeholder="min 8 characters"
          />
        </label>
        <button type="submit" disabled={loading}>
          {loading ? '...' : isRegister ? 'Register' : 'Login'}
        </button>
        <p className="toggle">
          {isRegister ? 'Already have an account?' : "Don't have an account?"}{' '}
          <button type="button" className="link" onClick={() => setIsRegister(!isRegister)}>
            {isRegister ? 'Sign In' : 'Register'}
          </button>
        </p>
      </form>
    </div>
  )
}

function Dashboard() {
  const { user } = useAuth()
  const [health, setHealth] = useState<any>(null)

  const checkHealth = async () => {
    try {
      const res = await fetch('/health/ready')
      setHealth(await res.json())
    } catch {
      setHealth({ status: 'unreachable' })
    }
  }

  return (
    <div className="dashboard">
      <main>
        <div className="card">
          <h2>Welcome back, {user?.email}</h2>
          <p>Auth service is operational. JWT tokens are issued via RS256 + JWKS.</p>
        </div>
        <div className="card">
          <h3>System Health</h3>
          <button onClick={checkHealth} className="btn">Check Identity Service</button>
          {health && (
            <pre className="health-output">
              {JSON.stringify(health, null, 2)}
            </pre>
          )}
        </div>
        <div className="card">
          <h3>JWT Details</h3>
          <ul>
            <li>Algorithm: RS256 (asymmetric)</li>
            <li>Access TTL: 15 min</li>
            <li>Refresh: HttpOnly cookie, 30d, rotating</li>
            <li>Revocation: Redis blacklist + token_version</li>
            <li>Hashing: Argon2id + pepper</li>
          </ul>
        </div>
      </main>
    </div>
  )
}

type View = 'dashboard' | 'catalog' | 'cart' | 'inventory' | 'orders'

function AppInner() {
  const { user, loading, logout } = useAuth()
  const [view, setView] = useState<View>('dashboard')
  if (loading) return <div className="loading">Loading...</div>
  if (!user) return <LoginForm />
  return (
    <div className="app-shell">
      <nav className="topnav">
        <div className="brand" onClick={() => setView('dashboard')}>NileCaer</div>
        <div className="nav-links">
          <button className={`nav-link ${view === 'dashboard' ? 'active' : ''}`} onClick={() => setView('dashboard')}>Dashboard</button>
          <button className={`nav-link ${view === 'catalog' ? 'active' : ''}`} onClick={() => setView('catalog')}>Catalog</button>
          <button className={`nav-link ${view === 'cart' ? 'active' : ''}`} onClick={() => setView('cart')}>Cart</button>
          <button className={`nav-link ${view === 'inventory' ? 'active' : ''}`} onClick={() => setView('inventory')}>Inventory</button>
          <button className={`nav-link ${view === 'orders' ? 'active' : ''}`} onClick={() => setView('orders')}>Orders</button>
        </div>
        <div className="header-right">
          <span className="badge">{user.role}</span>
          <span>{user.email}</span>
          <button onClick={logout} className="btn-logout">Logout</button>
        </div>
      </nav>
      {view === 'catalog' ? <CatalogPage /> : view === 'cart' ? <CartPage /> : view === 'inventory' ? <InventoryPage /> : view === 'orders' ? <OrderPage /> : <Dashboard />}
    </div>
  )
}

function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  )
}

export default App
