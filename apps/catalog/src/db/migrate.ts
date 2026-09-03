import fs from 'node:fs';
import path from 'node:path';
import { getPool } from '../lib/db.js';
import { config } from '../config.js';

async function main() {
  const pool = getPool();
  if (!pool) {
    console.warn('[migrate] no database pool; skipping migration (memory mode).');
    process.exit(0);
  }
  const sql = fs.readFileSync(path.join(import.meta.dirname, 'schema.sql'), 'utf8');
  await pool.query(sql);
  console.log('[migrate] schema applied');
}

main().then(() => process.exit(0)).catch((e) => {
  console.error('[migrate] failed', e);
  process.exit(1);
});
