/**
 * Breaks the running stack in four ways and checks that buyers and the database stay consistent.
 * Usage: pnpm demo:failures     (deletes existing bookings in the local demo database)
 */
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { api, EVENT_ID } from './lib.ts';

const DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgres://tickets:tickets@127.0.0.1:55432/tickets';
// Asynchronous on purpose: traffic must keep flowing while Docker does its work.
const compose = (...args: string[]) => promisify(execFile)('docker', ['compose', ...args]);
const resetEvent = () =>
  execFileSync('node', ['apps/api/src/db/reset.ts'], { env: { ...process.env, DATABASE_URL } });

const event = `/api/events/${EVENT_ID}`;

async function until(what: string, check: () => Promise<boolean>, seconds = 40) {
  for (let i = 0; i < seconds * 2; i++) {
    if (await check().catch(() => false)) return;
    await sleep(500);
  }
  assert.fail(`Timed out waiting until ${what}`);
}

async function newBuyer() {
  const userId = `drill-${randomUUID()}`;
  const { data } = await api(`${event}/queue`, { method: 'POST', userId });
  return {
    reserve: (tier = 'GA') =>
      api(`${event}/bookings`, {
        method: 'POST',
        userId,
        headers: { 'x-admission-pass': data?.pass?.token ?? '', 'idempotency-key': randomUUID() },
        body: { items: [{ tier, quantity: 1 }] },
      }),
    pay: (id: string, simulate = 'success') =>
      api(`${event}/bookings/${id}/payment`, { method: 'POST', userId, body: { simulate } }),
    booking: (id: string) => api(`${event}/bookings/${id}`, { userId }),
  };
}

async function redisGoesDown() {
  await compose('stop', 'redis');
  try {
    const person = await newBuyer();
    const { data: booking } = await person.reserve();
    const { data: paid } = await person.pay(booking.id);
    assert.equal(paid.status, 'confirmed');
  } finally {
    await compose('start', 'redis');
  }
  await until('the queue is back', async () => (await api(`${event}/queue`)).status === 200);
}

async function apiServerDiesDuringPayment() {
  const person = await newBuyer();
  const { data: booking } = await person.reserve('VIP');
  // The simulated bank takes the request and goes quiet, so a server is now waiting for it.
  const payment = person.pay(booking.id, 'timeout');
  await sleep(1000);
  await compose('kill', 'api'); // All of them: whichever server had the payment is certainly gone.
  await compose('up', '--wait', '--no-recreate', 'api');
  await payment;

  await until('the worker has finished the payment', async () => {
    const { data } = await person.booking(booking.id);
    return data.status === 'confirmed' && data.payment === 'captured';
  });
}

async function databaseGoesDown() {
  const person = await newBuyer();
  await api('/api/events');
  await compose('stop', 'postgres');
  try {
    await sleep(3000);
    assert.equal((await api('/api/events')).status, 200, 'browsing continues from the cache');
    const refused = await person.reserve();
    assert.equal(refused.status, 503);
    assert.equal(refused.data.error.code, 'OVERLOADED');
  } finally {
    await compose('start', 'postgres');
  }
  await until('booking works again', async () => (await person.reserve()).status === 201);
}

/**
 * Docker keeps a stopping container in DNS until it has exited, so nginx can answer the odd request
 * with a 502. Production load balancers stop sending traffic first. Either way the web app retries,
 * so this checks what a buyer notices: a request may need a second try, but never a third.
 */
async function scalingUnderTraffic() {
  const person = await newBuyer();
  const { data: booking } = await person.reserve();
  let [requests, retried, failed] = [0, 0, 0];
  let running = true;
  const traffic = Promise.all(
    Array.from({ length: 10 }, async () => {
      while (running) {
        requests++;
        // Not cacheable, so every request really reaches an API server and the database.
        if ((await person.booking(booking.id)).status !== 200) {
          retried++;
          await sleep(500);
          if ((await person.booking(booking.id)).status !== 200) failed++;
        }
        await sleep(20);
      }
    }),
  );
  await compose('up', '--wait', '--no-recreate', '--scale', 'api=5', 'api');
  await sleep(3000);
  await compose('up', '--wait', '--no-recreate', '--scale', 'api=3', 'api');
  await sleep(1000);
  running = false;
  await traffic;
  assert.equal(failed, 0, `${failed} of ${requests} requests failed twice`);
  return `${requests} requests, ${retried} needed a second try, none failed`;
}

resetEvent();
const drills = {
  'Redis goes down: buyers can still book and pay': redisGoesDown,
  'Every API server dies during a payment: the worker finishes it': apiServerDiesDuringPayment,
  'Postgres goes down: browsing works, booking fails cleanly, then recovers': databaseGoesDown,
  'Scaling from 3 to 5 servers and back under traffic': scalingUnderTraffic,
};
for (const [name, drill] of Object.entries(drills)) {
  const detail = await drill();
  console.log(`PASS  ${name}${detail ? ` (${detail})` : ''}`);
}
