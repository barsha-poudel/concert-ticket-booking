import { randomUUID } from 'node:crypto';
import type { BookingDetails, CreateBookingRequest, PaymentSimulation } from '@tickets/shared';
import type { FastifyInstance } from 'fastify';
import { createFastify, registerApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createContainer } from '../src/container.ts';
import { DEMO_EVENTS, type Inventory, seedEvent } from '../src/db/seed.ts';
import type { PaymentProvider, ProviderStatus } from '../src/services/paymentProvider.ts';

/** A payment provider that can misbehave on demand. */
export class FakeProvider implements PaymentProvider {
  readonly payments = new Map<string, ProviderStatus>();
  /** Runs while the buyer waits for the authorization. */
  beforeAnswer: () => Promise<void> = async () => {};
  fail: 'none' | 'request-lost' | 'answer-lost' | 'capture' = 'none';

  async authorize(id: string, _amount: number, simulate: PaymentSimulation) {
    if (this.fail === 'request-lost') throw new Error('connection refused');
    if (!this.payments.has(id)) {
      this.payments.set(id, simulate === 'decline' ? 'declined' : 'authorized');
    }
    await this.beforeAnswer();
    if (this.fail === 'answer-lost') throw new Error('timeout');
    return this.getStatus(id);
  }
  async getStatus(id: string) {
    return this.payments.get(id) ?? 'not_found';
  }
  async capture(id: string) {
    if (this.fail === 'capture') throw new Error('connection reset');
    this.payments.set(id, 'captured');
  }
  voidAttempts = 0;
  async void(id: string) {
    this.voidAttempts += 1;
    if (this.payments.get(id) === 'captured') throw new Error('already captured');
    this.payments.set(id, 'voided');
  }
  count(status: ProviderStatus) {
    return [...this.payments.values()].filter((s) => s === status).length;
  }
}

export interface TestServer {
  app: FastifyInstance;
  container: Awaited<ReturnType<typeof createContainer>>;
}

/** A complete API instance with its own connection pool, like one container in production. */
export async function startServer(
  provider: PaymentProvider = new FakeProvider(),
  env: Record<string, string> = {},
): Promise<TestServer> {
  const config = loadConfig({ ...process.env, ...env });
  const app = createFastify(config.LOG_LEVEL);
  const container = await createContainer(config, app.log, provider);
  await registerApp(app, { ...container, isShuttingDown: () => false });
  app.addHook('onClose', () => container.close());
  return { app, container };
}

/** Every test gets its own event, so tests cannot affect each other's tickets. */
export async function newEvent(server: TestServer, inventory: Partial<Inventory> = {}) {
  const eventId = `test-${randomUUID()}`;
  await seedEvent(server.container.pool, {
    ...DEMO_EVENTS[0],
    id: eventId,
    inventory: { VIP: 1, FRONT_ROW: 1, GA: 1, ...inventory },
  });
  return eventId;
}

type Items = CreateBookingRequest['items'];

/** A buyer who talks to one server. */
export function buyer(server: TestServer, eventId: string, userId = `user-${randomUUID()}`) {
  const headers: Record<string, string> = { 'x-user-id': userId };
  const url = `/api/events/${eventId}`;
  return {
    userId,
    async joinQueue() {
      const response = await server.app.inject({ method: 'POST', url: `${url}/queue`, headers });
      const ticket = response.json();
      if (ticket.pass) headers['x-admission-pass'] = ticket.pass.token;
      return ticket;
    },
    reserve(items: Items, key: string = randomUUID()) {
      return server.app.inject({
        method: 'POST',
        url: `${url}/bookings`,
        headers: { ...headers, 'idempotency-key': key },
        payload: { items },
      });
    },
    pay(bookingId: string, simulate: PaymentSimulation = 'success') {
      return server.app.inject({
        method: 'POST',
        url: `${url}/bookings/${bookingId}/payment`,
        headers,
        payload: { simulate },
      });
    },
    cancel(bookingId: string) {
      return server.app.inject({ method: 'DELETE', url: `${url}/bookings/${bookingId}`, headers });
    },
    async myBookings(): Promise<BookingDetails[]> {
      const response = await server.app.inject({ url: '/api/bookings', headers });
      return response.json().bookings;
    },
    async booking(bookingId: string): Promise<BookingDetails> {
      const response = await server.app.inject({ url: `${url}/bookings/${bookingId}`, headers });
      return response.json();
    },
  };
}

/** A buyer who is already through the waiting room. */
export async function admittedBuyer(server: TestServer, eventId: string, userId?: string) {
  const person = buyer(server, eventId, userId);
  await person.joinQueue();
  return person;
}

export async function expireHold(server: TestServer, bookingId: string) {
  const past = "now() - interval '1 second'";
  const { pool } = server.container;
  await pool.query(`UPDATE bookings SET hold_expires_at = ${past} WHERE id = $1`, [bookingId]);
  await pool.query(
    `UPDATE tickets SET hold_expires_at = ${past} WHERE booking_id = $1 AND status = 'held'`,
    [bookingId],
  );
}

/** Makes unfinished payments look abandoned, as if the process handling them had died. */
export async function expireLeases(server: TestServer) {
  await server.container.pool.query(
    `UPDATE payments SET lease_until = now() - interval '1 second'`,
  );
}

export async function countTickets(server: TestServer, eventId: string) {
  const { rows } = await server.container.pool.query<{ status: string; count: number }>(
    'SELECT status, count(*)::int AS count FROM tickets WHERE event_id = $1 GROUP BY status',
    [eventId],
  );
  return {
    available: 0,
    held: 0,
    sold: 0,
    ...Object.fromEntries(rows.map((r) => [r.status, r.count])),
  };
}
