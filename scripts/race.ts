/**
 * Sends many buyers through the waiting room and lets them book through the load balancer. Checks
 * in the database that no ticket was given out twice, and reports response times.
 *
 *   pnpm demo:race 1000                      everyone waits inside, then books in the same instant
 *   pnpm demo:race 1000 --paced --ga 5000    everyone books as soon as they are let in
 *
 * Deletes existing bookings in the local demo database.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import pg from 'pg';
import { api, apiWithRetry, EVENT_ID, inBatches } from './lib.ts';

const { values: options, positionals } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== '--'),
  allowPositionals: true,
  options: {
    paced: { type: 'boolean', default: false },
    ga: { type: 'string', default: '500' },
  },
});
const buyers = Number(positionals[0] ?? 1000);
const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://tickets:tickets@127.0.0.1:55432/tickets';
const run = Date.now();
const userId = (i: number) => `race-${run}-${i}`;

execFileSync('node', ['apps/api/src/db/reset.ts', '--ga', options.ga], {
  env: { ...process.env, DATABASE_URL },
});

async function getPass(i: number): Promise<string> {
  const queue = `/api/events/${EVENT_ID}/queue`;
  const joined = await apiWithRetry(queue, { method: 'POST', userId: userId(i) });
  let { pass, number, nowServing, admittedPerSecond } = joined.data;
  while (!pass) {
    await sleep(Math.max(200, ((number - nowServing) / admittedPerSecond) * 1000));
    ({ nowServing } = (await apiWithRetry(queue)).data);
    if (nowServing < number) continue;
    const redeemed = await apiWithRetry(`${queue}/pass`, {
      method: 'POST',
      userId: userId(i),
      body: { queueToken: joined.data.queueToken },
    });
    if (redeemed.status === 200) pass = redeemed.data;
  }
  return pass.token;
}

async function book(i: number, pass: string) {
  const started = performance.now();
  const response = await api(`/api/events/${EVENT_ID}/bookings`, {
    method: 'POST',
    userId: userId(i),
    headers: { 'x-admission-pass': pass, 'idempotency-key': randomUUID() },
    body: { items: [{ tier: i % 8 === 0 ? 'FRONT_ROW' : 'GA', quantity: 1 + (i % 3) }] },
  });
  return { ...response, ms: performance.now() - started };
}

console.log(`${buyers} buyers are joining the waiting room...`);
const started = performance.now();
let results: Awaited<ReturnType<typeof book>>[];
if (options.paced) {
  results = await inBatches(buyers, buyers, async (i) => book(i, await getPass(i)));
} else {
  const passes = await inBatches(buyers, 200, getPass);
  console.log('Everyone is in. All of them book 1-3 tickets now...');
  results = await Promise.all(passes.map((pass, i) => book(i, pass)));
}
const seconds = Math.round((performance.now() - started) / 1000);

const byStatus = Object.groupBy(results, (r) => String(r.status));
const held = (byStatus['201'] ?? []).flatMap((r) => r.data.tickets as string[]);
const answered = results.filter((r) => r.status < 500); // "Try again" answers are counted above.
const times = answered.map((r) => r.ms).sort((a, b) => a - b);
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
  'Duration including the queue': `${seconds} s`,
  'Booking p50 / p95 / p99': [0.5, 0.95, 0.99].map(percentile).join(' / '),
});
if (duplicates > 0 || mismatch) {
  console.error('FAILED: the database and the buyers disagree.');
  process.exit(1);
}
