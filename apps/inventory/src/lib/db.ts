import pg from 'pg';
import { config } from '../config.js';

const { Pool } = pg;

let pool: pg.Pool | null = null;
let dbHealthy = false;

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
    dbHealthy = true;
    pool.query('SELECT 1').then(() => {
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

export function __markDbUnhealthy() {
  dbHealthy = false;
}
