/**
 * Puts the demo event back on sale, deleting all bookings. For demos and end-to-end tests only.
 * Example: `pnpm db:reset --vip 1` leaves a single VIP ticket to fight over.
 */
import { parseArgs } from 'node:util';
import { createPool } from './pool.ts';
import { DEMO_INVENTORY, seedEvent } from './seed.ts';

const { DATABASE_URL, NODE_ENV, ALLOW_RESET } = process.env;
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
if (NODE_ENV === 'production' && ALLOW_RESET !== 'yes') {
  throw new Error('This deletes every booking. Set ALLOW_RESET=yes if you are sure.');
}

const { values } = parseArgs({
  // pnpm passes a literal "--" along when one is typed.
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  options: { vip: { type: 'string' }, front: { type: 'string' }, ga: { type: 'string' } },
});

const pool = createPool({ DATABASE_URL, DB_POOL_MAX: 1 });
await pool.query('TRUNCATE payments, tickets, booking_items, bookings');
const inventory = {
  VIP: Number(values.vip ?? DEMO_INVENTORY.VIP),
  FRONT_ROW: Number(values.front ?? DEMO_INVENTORY.FRONT_ROW),
  GA: Number(values.ga ?? DEMO_INVENTORY.GA),
};
await seedEvent(pool, undefined, inventory);
await pool.end();
console.log('Demo event is back on sale:', inventory);
