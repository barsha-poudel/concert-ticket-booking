/** Brings the database up to date and adds the demo event. Safe to run on every deploy. */
import { migrate } from './migrate.ts';
import { createPool } from './pool.ts';
import { seedEvent } from './seed.ts';

const { DATABASE_URL } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');

const pool = createPool({ DATABASE_URL, DB_POOL_MAX: 1 });
const applied = await migrate(pool);
await seedEvent(pool);
await pool.end();
console.log(`Database ready. Migrations applied: ${applied.join(', ') || 'none'}`);
