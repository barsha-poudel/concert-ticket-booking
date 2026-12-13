import pg from 'pg';
import type { TestProject } from 'vitest/node';
import { migrate } from '../src/db/migrate.ts';
import { createPool } from '../src/db/pool.ts';

/** Starts every run with an empty test database, built by the real migrations. */
export default async function setup(project: TestProject) {
  const url = new URL(project.config.env.DATABASE_URL ?? '');
  const name = url.pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error(`Refusing to wipe "${name}": not a test database`);

  const adminUrl = new URL(url);
  adminUrl.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: adminUrl.href });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${name}"`);
  await admin.end();

  const pool = createPool({ DATABASE_URL: url.href, DB_POOL_MAX: 1 });
  await migrate(pool);
  await pool.end();
}
