import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

let pool: pg.Pool | null = null;
let dbHealthy = false;

const memUsers = new Map<string, any>();
const memByEmail = new Map<string, string>();
const memRefresh = new Map<string, any>();

export function getPool(): pg.Pool | null {
  if (pool) return pool;
  try {
    pool = new Pool({
      connectionString: config.databaseUrl,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 3000,
    });
    pool.on('error', (e: Error) => {
      console.warn('[db] pool error', e.message);
      dbHealthy = false;
    });
    pool.query('SELECT 1').then(() => {
      dbHealthy = true;
      console.log('[db] connected');
    }).catch((e: Error) => {
      console.warn('[db] connect failed, using memory fallback:', e.message);
      dbHealthy = false;
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    console.warn('[db] init failed', msg);
    pool = null;
    dbHealthy = false;
  }
  return pool;
}

export async function isDbReady(): Promise<boolean> {
  if (!dbHealthy) return false;
  const p = getPool();
  if (!p) return false;
  try {
    await p.query('SELECT 1');
    return true;
  } catch {
    dbHealthy = false;
    return false;
  }
}

// --- User repo with fallback ---
export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: string;
  token_version: number;
  created_at: string;
  updated_at: string;
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
      return r.rows[0] || null;
    } catch (e: unknown) {
      dbHealthy = false;
    }
  }
  const id = memByEmail.get(email.toLowerCase());
  if (!id) return null;
  return memUsers.get(id) || null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query('SELECT * FROM users WHERE id = $1', [id]);
      return r.rows[0] || null;
    } catch (e: unknown) {
      dbHealthy = false;
    }
  }
  return memUsers.get(id) || null;
}

export async function createUser(row: { id: string; email: string; password_hash: string; role: string }): Promise<UserRow> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query(
        `INSERT INTO users (id, email, password_hash, role, token_version) VALUES ($1,$2,$3,$4,0) RETURNING *`,
        [row.id, row.email.toLowerCase(), row.password_hash, row.role]
      );
      return r.rows[0];
    } catch (e: any) {
      if (e.code === '23505') throw Object.assign(new Error('Email already exists'), { statusCode: 409 });
      console.warn('[db] createUser PG failed, falling back to memory:', e.message);
      dbHealthy = false;
    }
  }
  if (memByEmail.has(row.email.toLowerCase())) {
    throw Object.assign(new Error('Email already exists'), { statusCode: 409 });
  }
  const user: UserRow = {
    id: row.id,
    email: row.email.toLowerCase(),
    password_hash: row.password_hash,
    role: row.role,
    token_version: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  memUsers.set(row.id, user);
  memByEmail.set(row.email.toLowerCase(), row.id);
  return user;
}

export async function incrementTokenVersion(userId: string): Promise<void> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      await p.query('UPDATE users SET token_version = token_version + 1, updated_at = NOW() WHERE id = $1', [userId]);
      return;
    } catch (e: unknown) { dbHealthy = false; }
  }
  const u = memUsers.get(userId);
  if (u) {
    u.token_version += 1;
    u.updated_at = new Date().toISOString();
  }
}

// Refresh tokens
export interface RefreshRow {
  id: string;
  user_id: string;
  token_hash: string;
  family_id: string;
  expires_at: string;
  revoked: boolean;
  created_at: string;
}

export async function createRefreshToken(row: { id: string; user_id: string; token_hash: string; family_id: string; expires_at: Date }): Promise<void> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      await p.query(
        `INSERT INTO refresh_tokens (id, user_id, token_hash, family_id, expires_at, revoked) VALUES ($1,$2,$3,$4,$5,false)`,
        [row.id, row.user_id, row.token_hash, row.family_id, row.expires_at]
      );
      return;
    } catch (e: unknown) { dbHealthy = false; }
  }
  memRefresh.set(row.token_hash, { ...row, expires_at: row.expires_at.toISOString(), revoked: false, created_at: new Date().toISOString() });
}

export async function findRefreshByHash(hash: string): Promise<RefreshRow | null> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      const r = await p.query('SELECT * FROM refresh_tokens WHERE token_hash = $1', [hash]);
      return r.rows[0] || null;
    } catch (e: unknown) { dbHealthy = false; }
  }
  return memRefresh.get(hash) || null;
}

export async function revokeRefreshFamily(family_id: string): Promise<void> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      await p.query('UPDATE refresh_tokens SET revoked = true WHERE family_id = $1', [family_id]);
      return;
    } catch (e: unknown) { dbHealthy = false; }
  }
  for (const [k, v] of memRefresh.entries()) {
    if (v.family_id === family_id) v.revoked = true;
  }
}

export async function revokeRefreshByHash(hash: string): Promise<void> {
  const p = getPool();
  if (p && dbHealthy) {
    try {
      await p.query('UPDATE refresh_tokens SET revoked = true WHERE token_hash = $1', [hash]);
      return;
    } catch (e: unknown) { dbHealthy = false; }
  }
  const v = memRefresh.get(hash);
  if (v) v.revoked = true;
}

// For tests: clear mem
export function __clearMem() {
  memUsers.clear();
  memByEmail.clear();
  memRefresh.clear();
  dbHealthy = false;
  pool = null;
}
