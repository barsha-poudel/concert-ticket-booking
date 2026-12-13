import type { QueueTicket } from '@tickets/shared';
import { Redis } from 'ioredis';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { admittedBuyer, buyer, newEvent, startServer, type TestServer } from './harness.ts';

const RATE = 10;
let server: TestServer;
let redis: Redis;

beforeAll(async () => {
  server = await startServer(undefined, { ADMISSION_RATE_PER_SECOND: String(RATE) });
  redis = new Redis(process.env.REDIS_URL ?? '');
});
afterEach(() => redis.flushdb());
afterAll(async () => {
  await server.app.close();
  redis.disconnect();
});

const redeem = (eventId: string, userId: string, queueToken: string) =>
  server.app.inject({
    method: 'POST',
    url: `/api/events/${eventId}/queue/pass`,
    headers: { 'x-user-id': userId },
    payload: { queueToken },
  });

test('on a quiet day a buyer gets in immediately', async () => {
  const ticket = await buyer(server, await newEvent(server)).joinQueue();
  expect(ticket).toMatchObject({ number: 1, nowServing: 1 });
  expect(ticket.pass.token).toBeTruthy();
});

test('a crowd is let in at the configured pace, in order', async () => {
  const eventId = await newEvent(server);
  const people = Array.from({ length: 30 }, () => buyer(server, eventId));
  const tickets: QueueTicket[] = [];
  for (const person of people) tickets.push(await person.joinQueue());

  expect(tickets.map((t) => t.number)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
  const admitted = tickets.filter((t) => t.pass).length;
  expect(admitted).toBeGreaterThanOrEqual(RATE);
  expect(admitted).toBeLessThan(20);

  const last = { person: people[29], ticket: tickets[29] };
  const early = await redeem(eventId, last.person?.userId ?? '', last.ticket?.queueToken ?? '');
  expect(early.json().error.code).toBe('NOT_YOUR_TURN');

  await expect
    .poll(async () => (await server.container.waitingRoom.status(eventId)).nowServing, {
      timeout: 5000,
    })
    .toBe(30);
  const onTime = await redeem(eventId, last.person?.userId ?? '', last.ticket?.queueToken ?? '');
  expect(onTime.statusCode).toBe(200);
});

test('joining again keeps your place while you wait', async () => {
  const eventId = await newEvent(server);
  for (let i = 0; i < 30; i++) await buyer(server, eventId).joinQueue();
  const person = buyer(server, eventId);
  const first = await person.joinQueue();
  expect(first.pass).toBeNull();
  await buyer(server, eventId).joinQueue();
  expect((await person.joinQueue()).number).toBe(first.number);
});

test('someone who already got in cannot use the old number to skip the line', async () => {
  const eventId = await newEvent(server);
  const person = buyer(server, eventId);
  expect((await person.joinQueue()).pass).toBeTruthy();
  for (let i = 0; i < 30; i++) await buyer(server, eventId).joinQueue();

  expect((await person.joinQueue()).pass).toBeNull();
});

test('the line moves at full pace even if nobody checks it for a while', async () => {
  const eventId = await newEvent(server);
  for (let i = 0; i < 50; i++) await buyer(server, eventId).joinQueue();
  const before = (await server.container.waitingRoom.status(eventId)).nowServing;

  await new Promise((resolve) => setTimeout(resolve, 2500));

  const after = (await server.container.waitingRoom.status(eventId)).nowServing;
  expect(after - before).toBeGreaterThanOrEqual(24);
});

test('booking needs a pass that belongs to this buyer and this event', async () => {
  const [eventId, otherEvent] = [await newEvent(server), await newEvent(server)];
  const items = [{ tier: 'GA' as const, quantity: 1 }];

  const noPass = await buyer(server, eventId).reserve(items);
  expect(noPass.statusCode).toBe(403);

  const { pass } = await buyer(server, otherEvent, 'alice').joinQueue();
  const attempt = (userId: string, token: string) =>
    server.app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/bookings`,
      headers: { 'x-user-id': userId, 'x-admission-pass': token, 'idempotency-key': 'key-12345' },
      payload: { items },
    });
  expect((await attempt('alice', pass.token)).statusCode).toBe(403); // another event
  expect((await attempt('mallory', pass.token)).statusCode).toBe(403); // another buyer
  expect((await attempt('alice', `${pass.token}x`)).statusCode).toBe(403); // forged
  expect((await attempt('alice', 'not-a-token')).statusCode).toBe(403);
});

test('if Redis loses its data, waiting buyers are told to join again', async () => {
  const eventId = await newEvent(server);
  const person = buyer(server, eventId);
  for (let i = 0; i < 20; i++) await buyer(server, eventId).joinQueue();
  const ticket = await person.joinQueue();
  await redis.flushdb();

  const response = await redeem(eventId, person.userId, ticket.queueToken);
  expect(response.json().error.code).toBe('QUEUE_RESET');
});

test('without Redis, a limited number of buyers can still book', async () => {
  const offline = await startServer(undefined, { REDIS_URL: 'redis://127.0.0.1:1' });
  try {
    const eventId = await newEvent(offline);
    const person = await admittedBuyer(offline, eventId);
    expect((await person.reserve([{ tier: 'GA', quantity: 1 }])).statusCode).toBe(201);

    const rest = await Promise.all(
      Array.from({ length: 80 }, () => buyer(offline, eventId).joinQueue()),
    );
    // 20 per second, and the burst may touch two seconds.
    expect(rest.filter((ticket) => ticket.pass).length).toBeLessThanOrEqual(40);
    expect(rest.some((ticket) => ticket.error?.code === 'OVERLOADED')).toBe(true);
  } finally {
    await offline.app.close();
  }
});

test('one user cannot flood the API', async () => {
  const person = buyer(server, await newEvent(server));
  const answers = [];
  for (let i = 0; i < 25; i++) answers.push(await person.joinQueue());
  expect(answers.filter((a) => a.error?.code === 'RATE_LIMITED')).toHaveLength(5);
});
