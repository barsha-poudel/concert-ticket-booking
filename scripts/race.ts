/**
 * Many buyers pass the waiting room, then all try to book at the same moment through the load
 * balancer. Checks in the database that no ticket was sold twice, and reports response times.
 *
 * Usage: pnpm demo:race [buyers]     (deletes existing bookings in the local demo database)
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { api, EVENT_ID, inBatches } from './lib.ts';

const buyers = Number(process.argv[2] ?? 1000);
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://tickets:tickets@127.0.0.1:55432/tickets';
const run = Date.now();
const userId = (i: number) => `race-${run}-${i}`;

execFileSync('node', ['apps/api/src/db/reset.ts'], { env: { ...process.env, DATABASE_URL } });

console.log(`${buyers} buyers are joining the waiting room...`);
const passes = await inBatches(buyers, 200, async (i) => {
  const joined = await api(`/api/events/${EVENT_ID}/queue`, { method: 'POST', userId: userId(i) });
  let { pass, number, nowServing, admittedPerSecond } = joined.data;
  while (!pass) {
    await sleep(Math.max(200, ((number - nowServing) / admittedPerSecond) * 1000));
    const redeemed = await api(`/api/events/${EVENT_ID}/queue/pass`, {
      method: 'POST',
      userId: userId(i),
      body: { queueToken: joined.data.queueToken },
    });
    if (redeemed.status === 200) pass = redeemed.data;
    else ({ nowServing } = (await api(`/api/events/${EVENT_ID}/queue`)).data);
  }
  return pass.token as string;
});

console.log('Everyone is in. All of them book 1-3 tickets now...');
const results = await Promise.all(
  passes.map(async (pass, i) => {
    const started = performance.now();
    const response = await api(`/api/events/${EVENT_ID}/bookings`, {
      method: 'POST',
      userId: userId(i),
      headers: { 'x-admission-pass': pass, 'idempotency-key': randomUUID() },
      body: { items: [{ tier: i % 8 === 0 ? 'FRONT_ROW' : 'GA', quantity: 1 + (i % 3) }] },
    });
    return { ...response, ms: performance.now() - started };
  }),
);

const byStatus = Object.groupBy(results, (r) => String(r.status));
const held = (byStatus['201'] ?? []).flatMap((r) => r.data.tickets as string[]);
const times = results.map((r) => r.ms).sort((a, b) => a - b);
const percentile = (p: number) => `${Math.round(times[Math.ceil(times.length * p) - 1] ?? 0)} ms`;

const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
const { rows } = await db.query<{ held: number }>(
  `SELECT count(*)::int AS held FROM tickets WHERE status <> 'available'`,
);
await db.end();

const duplicates = held.length - new Set(held).size;
const mismatch = held.length !== rows[0]?.held;
console.table({
  'Responses by status': Object.entries(byStatus)
    .map(([status, list]) => `${status}: ${list?.length}`)
    .join(', '),
  'Tickets promised to buyers': held.length,
  'Tickets held in the database': rows[0]?.held,
  'Tickets given to two buyers': duplicates,
  'p50 / p95 / p99': [0.5, 0.95, 0.99].map(percentile).join(' / '),
});
if (duplicates > 0 || mismatch) {
  console.error('FAILED: the database and the buyers disagree.');
  process.exit(1);
}
