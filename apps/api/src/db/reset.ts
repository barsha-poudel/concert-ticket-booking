/**
 * Puts all demo events back on sale, deleting every booking. For demos and browser tests only.
 * The options change the first event, Nepathya: `pnpm db:reset --vip 1` leaves a single VIP
 * ticket to fight over.
 */
import { parseArgs } from 'node:util';
import { createPool } from './pool.ts';
import { DEMO_EVENTS, seedEvent } from './seed.ts';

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
const [first, ...others] = DEMO_EVENTS;
await pool.query('DELETE FROM tiers WHERE event_id <> ALL($1)', [DEMO_EVENTS.map((e) => e.id)]);
await pool.query('DELETE FROM events WHERE id <> ALL($1)', [DEMO_EVENTS.map((e) => e.id)]);
const inventory = {
  VIP: Number(values.vip ?? first.inventory.VIP),
  FRONT_ROW: Number(values.front ?? first.inventory.FRONT_ROW),
  GA: Number(values.ga ?? first.inventory.GA),
};
for (const event of [{ ...first, inventory }, ...others]) await seedEvent(pool, event);
await pool.end();
console.log(`All events are back on sale. ${first.artist}:`, inventory);
