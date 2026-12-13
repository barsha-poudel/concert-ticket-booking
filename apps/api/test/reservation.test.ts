import { randomUUID } from 'node:crypto';
import type { BookingDetails } from '@tickets/shared';
import { afterAll, beforeAll, expect, test } from 'vitest';
import {
  admittedBuyer,
  countTickets,
  expireHold,
  newEvent,
  startServer,
  type TestServer,
} from './harness.ts';

// Two instances with separate connection pools: nothing in memory can be coordinating them.
let servers: [TestServer, TestServer];
let server: TestServer;

beforeAll(async () => {
  servers = [await startServer(), await startServer()];
  server = servers[0];
});
afterAll(() => Promise.all(servers.map(({ app }) => app.close())));

const crowd = (size: number, eventId: string) =>
  Promise.all(
    Array.from({ length: size }, (_, i) => admittedBuyer(servers[i % 2] as TestServer, eventId)),
  );

test('100 buyers race for 10 tickets: exactly 10 win, each with a different ticket', async () => {
  const eventId = await newEvent(server, { VIP: 10 });
  const buyers = await crowd(100, eventId);

  const responses = await Promise.all(buyers.map((b) => b.reserve([{ tier: 'VIP', quantity: 1 }])));

  const won = responses.filter((r) => r.statusCode === 201);
  const lost = responses.filter((r) => r.statusCode === 409);
  expect(won).toHaveLength(10);
  expect(lost).toHaveLength(90);
  expect(new Set(won.flatMap((r) => r.json<BookingDetails>().tickets)).size).toBe(10);
  expect(lost[0]?.json().error.code).toBe('NOT_ENOUGH_TICKETS');
});

test('the last ticket goes to one buyer, every time', async () => {
  for (let round = 0; round < 25; round++) {
    const eventId = await newEvent(server, { VIP: 1 });
    const buyers = await crowd(3, eventId);
    const responses = await Promise.all(
      buyers.map((b) => b.reserve([{ tier: 'VIP', quantity: 1 }])),
    );
    expect(responses.map((r) => r.statusCode).sort()).toEqual([201, 409, 409]);
  }
});

test('buyers of several tickets get all of them or none', async () => {
  const eventId = await newEvent(server, { GA: 50 });
  const buyers = await crowd(40, eventId);

  const responses = await Promise.all(buyers.map((b) => b.reserve([{ tier: 'GA', quantity: 3 }])));

  const won = responses.filter((r) => r.statusCode === 201).map((r) => r.json<BookingDetails>());
  expect(won.every((booking) => booking.tickets.length === 3)).toBe(true);
  expect(new Set(won.flatMap((b) => b.tickets)).size).toBe(won.length * 3);
  expect((await countTickets(server, eventId)).held).toBe(won.length * 3);
});

test('20 copies of the same request create one booking', async () => {
  const eventId = await newEvent(server, { GA: 100 });
  const [a, b] = await Promise.all(
    servers.map((s) => admittedBuyer(s, eventId, `impatient-${eventId}`)),
  );
  const key = randomUUID();

  const responses = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      (i % 2 ? a : b)?.reserve([{ tier: 'GA', quantity: 2 }], key),
    ),
  );

  expect(new Set(responses.map((r) => r?.json().id)).size).toBe(1);
  expect(responses.filter((r) => r?.statusCode === 201)).toHaveLength(1);
  expect(responses.filter((r) => r?.statusCode === 200)).toHaveLength(19);
  expect((await countTickets(server, eventId)).held).toBe(2);
});

test('an idempotency key cannot be reused for a different booking', async () => {
  const eventId = await newEvent(server, { GA: 10 });
  const person = await admittedBuyer(server, eventId);
  const key = randomUUID();

  await person.reserve([{ tier: 'GA', quantity: 1 }], key);
  const response = await person.reserve([{ tier: 'GA', quantity: 2 }], key);

  expect(response.statusCode).toBe(422);
  expect(response.json().error.code).toBe('IDEMPOTENCY_KEY_REUSED');
});

test('a shortage in one tier leaves nothing held in the others', async () => {
  const eventId = await newEvent(server, { VIP: 1, GA: 10 });
  const person = await admittedBuyer(server, eventId);

  const response = await person.reserve([
    { tier: 'GA', quantity: 4 },
    { tier: 'VIP', quantity: 2 },
  ]);

  expect(response.statusCode).toBe(409);
  expect(response.json().error.details.shortages).toEqual([
    { tier: 'VIP', requested: 2, available: 1 },
  ]);
  expect(await countTickets(server, eventId)).toMatchObject({ held: 0, sold: 0 });
});

test('the same key works again after a shortage', async () => {
  const eventId = await newEvent(server, { VIP: 1 });
  const [first, second] = await crowd(2, eventId);
  const held = (await first?.reserve([{ tier: 'VIP', quantity: 1 }]))?.json();
  const key = randomUUID();
  expect((await second?.reserve([{ tier: 'VIP', quantity: 1 }], key))?.statusCode).toBe(409);

  await first?.cancel(held.id);

  expect((await second?.reserve([{ tier: 'VIP', quantity: 1 }], key))?.statusCode).toBe(201);
});

test('an expired hold can be taken by someone else without any cleanup job', async () => {
  const eventId = await newEvent(server, { VIP: 1 });
  const [slow, quick] = await crowd(2, eventId);
  const first = (await slow?.reserve([{ tier: 'VIP', quantity: 1 }]))?.json();
  await expireHold(server, first.id);

  const second = await quick?.reserve([{ tier: 'VIP', quantity: 1 }]);

  expect(second?.statusCode).toBe(201);
  expect(await slow?.booking(first.id)).toMatchObject({ status: 'expired', tickets: [] });
});

test('the cleanup job returns expired tickets and leaves valid holds alone', async () => {
  const eventId = await newEvent(server, { GA: 5 });
  const [late, onTime] = await crowd(2, eventId);
  const expired = (await late?.reserve([{ tier: 'GA', quantity: 2 }]))?.json();
  await onTime?.reserve([{ tier: 'GA', quantity: 1 }]);
  await expireHold(server, expired.id);

  await Promise.all(servers.map((s) => s.container.bookings.closeExpired()));

  expect(await countTickets(server, eventId)).toMatchObject({ held: 1 });
});

test('totals use the prices from the brief', async () => {
  const eventId = await newEvent(server, { VIP: 1, FRONT_ROW: 2, GA: 3 });
  const person = await admittedBuyer(server, eventId);
  const response = await person.reserve([
    { tier: 'VIP', quantity: 1 },
    { tier: 'FRONT_ROW', quantity: 2 },
    { tier: 'GA', quantity: 3 },
  ]);
  expect(response.json()).toMatchObject({ totalCents: 230_00, status: 'pending' });
  expect(response.json().holdSecondsLeft).toBeGreaterThan(295);
});

test.each([
  ['no items', []],
  ['zero tickets', [{ tier: 'GA', quantity: 0 }]],
  ['a fraction', [{ tier: 'GA', quantity: 1.5 }]],
  ['an unknown tier', [{ tier: 'BACKSTAGE', quantity: 1 }]],
  [
    'a repeated tier',
    [
      { tier: 'GA', quantity: 1 },
      { tier: 'GA', quantity: 1 },
    ],
  ],
  [
    'more than 10 tickets',
    [
      { tier: 'GA', quantity: 8 },
      { tier: 'VIP', quantity: 3 },
    ],
  ],
])('rejects %s', async (_name, items) => {
  const person = await admittedBuyer(server, 'any-event');
  const response = await person.reserve(items as never);
  expect(response.statusCode).toBe(400);
  expect(response.json().error.code).toBe('VALIDATION_FAILED');
});

test('a booking is invisible to other users', async () => {
  const eventId = await newEvent(server);
  const [owner, stranger] = await crowd(2, eventId);
  const booking = (await owner?.reserve([{ tier: 'GA', quantity: 1 }]))?.json();

  expect((await stranger?.cancel(booking.id))?.statusCode).toBe(404);
  expect((await stranger?.pay(booking.id))?.statusCode).toBe(404);
  expect(await stranger?.booking(booking.id)).toMatchObject({ error: { code: 'NOT_FOUND' } });
});

test('"My tickets" lists holds and paid bookings of this user only', async () => {
  const eventId = await newEvent(server, { GA: 5 });
  const [me, other] = await crowd(2, eventId);
  const items = [{ tier: 'GA' as const, quantity: 1 }];
  const reserveOne = async (person = me) => (await person?.reserve(items))?.json().id as string;
  const [held, expired, cancelled] = [await reserveOne(), await reserveOne(), await reserveOne()];
  await reserveOne(other);
  await expireHold(server, expired);
  await me?.cancel(cancelled);

  expect((await me?.myBookings())?.map((b) => b.id)).toEqual([held]);
});

test('the database itself refuses a sold ticket without an owner', async () => {
  const eventId = await newEvent(server);
  const update = server.container.pool.query(
    `UPDATE tickets SET status = 'sold' WHERE event_id = $1 AND tier_code = 'VIP'`,
    [eventId],
  );
  await expect(update).rejects.toThrow('tickets_owner_matches_status');
});
