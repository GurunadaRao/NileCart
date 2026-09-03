const API = '/api';

export interface User {
  id: string;
  email: string;
  role: string;
}

export interface AuthResponse {
  accessToken: string;
  expiresIn: number;
  user: User;
}

// Access token stored in memory (not localStorage) — XSS-safe
let accessToken: string | null = null;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

function setAccessToken(token: string, expiresIn: number) {
  accessToken = token;
  // Auto-refresh 30s before expiry
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => silentRefresh(), (expiresIn - 30) * 1000);
}

export function getAccessToken(): string | null {
  return accessToken;
}

export async function register(email: string, password: string): Promise<{ user: User }> {
  const res = await fetch(`${API}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Registration failed');
  return data;
}

export async function login(email: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    credentials: 'include', // send/receive httpOnly cookies
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Login failed');
  setAccessToken(data.accessToken, data.expiresIn);
  return data;
}

export async function silentRefresh(): Promise<boolean> {
  try {
    const res = await fetch(`${API}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (!res.ok) {
      accessToken = null;
      return false;
    }
    const data = await res.json();
    setAccessToken(data.accessToken, data.expiresIn);
    return true;
  } catch {
    accessToken = null;
    return false;
  }
}

export async function logout(): Promise<void> {
  try {
    await fetch(`${API}/auth/logout`, {
      method: 'POST',
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      credentials: 'include',
    });
  } finally {
    accessToken = null;
    if (refreshTimer) clearTimeout(refreshTimer);
  }
}

export async function me(): Promise<{ user: User; token: { jti: string; exp: number } } | null> {
  if (!accessToken) return null;
  const res = await fetch(`${API}/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    credentials: 'include',
  });
  if (!res.ok) {
    // try silent refresh
    const ok = await silentRefresh();
    if (!ok) return null;
    // retry with new token
    const retry = await fetch(`${API}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      credentials: 'include',
    });
    if (!retry.ok) return null;
    return retry.json();
  }
  return res.json();
}
