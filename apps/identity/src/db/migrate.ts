import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { config } from '../config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function run() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  try {
    await pool.query(sql);
    console.log('[migrate] schema applied');
  } catch (e: any) {
    console.error('[migrate] failed', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

run();
