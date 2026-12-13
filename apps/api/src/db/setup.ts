/** Brings the database up to date and adds the demo events. Safe to run on every deploy. */
import { migrate } from './migrate.ts';
import { createPool } from './pool.ts';
import { DEMO_EVENTS, seedEvent } from './seed.ts';

const { DATABASE_URL } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');

const pool = createPool({ DATABASE_URL, DB_POOL_MAX: 1 });
const applied = await migrate(pool);
for (const event of DEMO_EVENTS) await seedEvent(pool, event);
await pool.end();
console.log(`Database ready. Migrations applied: ${applied.join(', ') || 'none'}`);
