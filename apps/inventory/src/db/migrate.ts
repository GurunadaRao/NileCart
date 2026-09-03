import fs from 'node:fs';
import path from 'node:path';
import { getPool } from '../lib/db.js';
import { config } from '../config.js';

export async function migrate(): Promise<void> {
  const pool = getPool();
  if (!pool) {
    console.warn('[migrate] no database pool; skipping migration (memory mode).');
    return;
  }
  const sql = fs.readFileSync(path.join(import.meta.dirname, 'schema.sql'), 'utf8');
  try {
    await pool.query(sql);
    console.log('[migrate] schema applied');
  } catch (e: any) {
    console.error('[migrate] failed', e.message);
    throw e;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrate()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
