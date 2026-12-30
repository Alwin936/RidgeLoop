import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const url = process.env.DATABASE_URL || '', ssl = (process.env.DATABASE_SSL || '').toLowerCase();
// Without DATABASE_URL the server still runs, but nothing is saved and every car may be driven.
export const pool = url ? new pg.Pool({
  connectionString: url, max: Number(process.env.DATABASE_POOL) || 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000,
  // 'no-verify': encrypted, for hosts whose certificate Node does not know
  ...(ssl === 'no-verify' ? { ssl: { rejectUnauthorized: false } } : ssl === 'off' ? { ssl: false } : {}),
}) : null;
pool?.on('error', e => console.error('database connection lost:', e.message));     // the pool opens a new one when needed

export async function transaction(work) {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const r = await work(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
}

// Runs each file of migrations/ once, in order. Safe when two servers start at the same time.
export async function migrate() {
  const dir = new URL('../migrations/', import.meta.url), files = (await readdir(dir)).filter(f => f.endsWith('.sql')).sort();
  await transaction(async c => {
    await c.query('SELECT pg_advisory_xact_lock(7245001)');
    await c.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz NOT NULL DEFAULT now())');
    const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map(r => r.name));
    for (const f of files) if (!done.has(f)) {
      await c.query(await readFile(new URL(f, dir), 'utf8'));
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [f]); console.log('database: ran', f);
    }
  });
}
