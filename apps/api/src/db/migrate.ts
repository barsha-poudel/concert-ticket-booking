import { readdir, readFile } from 'node:fs/promises';
import { type Pool, withTransaction } from './pool.ts';

const MIGRATIONS = new URL('./migrations/', import.meta.url);

/** Applies new .sql files in name order, each exactly once. */
export async function migrate(pool: Pool): Promise<string[]> {
  return withTransaction(pool, async (tx) => {
    // If several instances start together, only one migrates. The others wait, then find no work.
    await tx.query("SET LOCAL lock_timeout = '60s'");
    await tx.query("SET LOCAL statement_timeout = '60s'");
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('ticket-migrations'))");
    await tx.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const { rows } = await tx.query<{ name: string }>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map((row) => row.name));

    const files = (await readdir(MIGRATIONS)).filter((name) => name.endsWith('.sql')).sort();
    const pending = files.filter((name) => !done.has(name));
    for (const name of pending) {
      await tx.query(await readFile(new URL(name, MIGRATIONS), 'utf8'));
      await tx.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
    }
    return pending;
  });
}
