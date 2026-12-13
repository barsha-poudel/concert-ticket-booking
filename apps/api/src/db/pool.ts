import pg from 'pg';
import type { Config } from '../config.ts';

export type Pool = pg.Pool;
export type Tx = pg.PoolClient;
/** Anything that can run a query: the pool, or a transaction in progress. */
export type Queryable = Pick<pg.Pool | pg.PoolClient, 'query'>;

export function createPool(config: Pick<Config, 'DATABASE_URL' | 'DB_POOL_MAX'>): Pool {
  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    max: config.DB_POOL_MAX,
    // Under overload, fail fast with a 503 instead of letting requests pile up.
    connectionTimeoutMillis: 1000,
    statement_timeout: 2000,
    lock_timeout: 1000,
    idle_in_transaction_session_timeout: 5000,
  });
  // Without a listener, an idle connection dropped by a failover would crash the process.
  pool.on('error', () => {});
  return pool;
}

/**
 * Runs `work` in a READ COMMITTED transaction. Safety comes from row locks and
 * conditional updates, so a stricter isolation level (and its retries) is not needed.
 */
export async function withTransaction<T>(pool: Pool, work: (tx: Tx) => Promise<T>): Promise<T> {
  const tx = await pool.connect();
  let broken: Error | undefined;
  try {
    await tx.query('BEGIN');
    const result = await work(tx);
    await tx.query('COMMIT');
    return result;
  } catch (error) {
    await tx.query('ROLLBACK').catch((rollbackError: Error) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    // A connection that cannot roll back is discarded, not returned to the pool.
    tx.release(broken);
  }
}
