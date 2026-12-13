import type { BookingDetails } from '@tickets/shared';
import { afterEach, beforeEach, expect, test } from 'vitest';
import {
  admittedBuyer,
  countTickets,
  expireHold,
  expireLeases,
  FakeProvider,
  newEvent,
  startServer,
  type TestServer,
} from './harness.ts';

let provider: FakeProvider;
let server: TestServer;
/** Shares the database and provider with `server`, like the worker container does. */
let worker: TestServer;

beforeEach(async () => {
  provider = new FakeProvider();
  server = await startServer(provider);
  worker = await startServer(provider);
});
afterEach(() => Promise.all([server.app.close(), worker.app.close()]));

async function heldVip() {
  const eventId = await newEvent(server, { VIP: 1 });
  const person = await admittedBuyer(server, eventId);
  const booking: BookingDetails = (await person.reserve([{ tier: 'VIP', quantity: 1 }])).json();
  return { eventId, person, booking };
}

test('paying confirms the booking and takes the money once', async () => {
  const { eventId, person, booking } = await heldVip();

  const response = await person.pay(booking.id);

  expect(response.statusCode).toBe(200);
  expect(response.json()).toMatchObject({
    status: 'confirmed',
    payment: 'captured',
    tickets: ['VIP-001'],
  });
  expect((await countTickets(server, eventId)).sold).toBe(1);

  await person.pay(booking.id); // Paying again changes nothing.
  expect(provider.payments.size).toBe(1);
});

test('a declined payment keeps the hold, so the buyer can try again', async () => {
  const { person, booking } = await heldVip();

  const declined = await person.pay(booking.id, 'decline');
  expect(declined.json()).toMatchObject({ status: 'pending', payment: 'declined' });

  const retry = await person.pay(booking.id);
  expect(retry.json()).toMatchObject({ status: 'confirmed', payment: 'captured' });
});

test('clicking Pay 10 times at once charges once', async () => {
  const { person, booking } = await heldVip();
  provider.beforeAnswer = () => new Promise((resolve) => setTimeout(resolve, 100));

  const responses = await Promise.all(Array.from({ length: 10 }, () => person.pay(booking.id)));

  expect(responses.filter((r) => r.statusCode === 200)).toHaveLength(1);
  expect(responses.filter((r) => r.json().error?.code === 'PAYMENT_IN_PROGRESS')).toHaveLength(9);
  expect(provider.count('captured')).toBe(1);
});

test('if the ticket is resold while a payment is in flight, the late payment is voided', async () => {
  const { eventId, person, booking } = await heldVip();
  const rival = await admittedBuyer(server, eventId);
  let rivalBooking: BookingDetails | undefined;
  provider.beforeAnswer = async () => {
    await expireHold(server, booking.id);
    rivalBooking = (await rival.reserve([{ tier: 'VIP', quantity: 1 }])).json();
  };

  const late = await person.pay(booking.id);

  expect(late.json()).toMatchObject({ status: 'expired', payment: 'voided', tickets: [] });
  expect(provider.count('voided')).toBe(1);
  expect(provider.count('captured')).toBe(0);

  provider.beforeAnswer = async () => {};
  const paid = await rival.pay(rivalBooking?.id ?? '');
  expect(paid.json()).toMatchObject({ status: 'confirmed', tickets: ['VIP-001'] });
});

test('a payment that finishes just after the hold is honoured if nobody took the ticket', async () => {
  const { person, booking } = await heldVip();
  provider.beforeAnswer = () => expireHold(server, booking.id);

  expect((await person.pay(booking.id)).json()).toMatchObject({ status: 'confirmed' });
});

test('a payment cannot start after the hold has expired', async () => {
  const { person, booking } = await heldVip();
  await expireHold(server, booking.id);

  const response = await person.pay(booking.id);

  expect(response.json().error.code).toBe('HOLD_EXPIRED');
  expect(provider.payments.size).toBe(0);
});

test('timeout after the provider accepted: the worker confirms the booking', async () => {
  const { person, booking } = await heldVip();
  provider.fail = 'answer-lost';

  const response = await person.pay(booking.id);
  expect(response.statusCode).toBe(202);
  expect(response.json()).toMatchObject({ status: 'pending', payment: 'processing' });

  // The live request still has its lease, so the worker leaves the payment alone.
  expect(await worker.container.payments.recoverUnfinished()).toBe(0);

  provider.fail = 'none';
  await expireLeases(server);
  await worker.container.payments.recoverUnfinished();
  expect(await person.booking(booking.id)).toMatchObject({
    status: 'confirmed',
    payment: 'captured',
  });
});

test('request never reached the provider: the worker clears it and the buyer can retry', async () => {
  const { person, booking } = await heldVip();
  provider.fail = 'request-lost';
  await person.pay(booking.id);

  provider.fail = 'none';
  await expireLeases(server);
  await worker.container.payments.recoverUnfinished();
  expect(await person.booking(booking.id)).toMatchObject({ status: 'pending', payment: 'voided' });

  expect((await person.pay(booking.id)).json()).toMatchObject({ status: 'confirmed' });
  expect(provider.count('captured')).toBe(1);
});

test('crash between selling the ticket and taking the money: the worker takes the money', async () => {
  const { person, booking } = await heldVip();
  provider.fail = 'capture';

  const response = await person.pay(booking.id);
  expect(response.json()).toMatchObject({ status: 'confirmed', payment: 'capture_pending' });

  provider.fail = 'none';
  await expireLeases(server);
  await worker.container.payments.recoverUnfinished();
  expect((await person.booking(booking.id)).payment).toBe('captured');
});

test('several workers and a slow request settle the same payment only once', async () => {
  const { eventId, person, booking } = await heldVip();
  provider.beforeAnswer = async () => {
    await expireLeases(server);
    await Promise.all([1, 2, 3].map(() => worker.container.payments.recoverUnfinished()));
  };

  expect((await person.pay(booking.id)).json()).toMatchObject({ status: 'confirmed' });
  expect(provider.count('captured')).toBe(1);
  expect(provider.voidAttempts).toBe(0);
  expect((await countTickets(server, eventId)).sold).toBe(1);
});

test('the cleanup job does not close a booking while it is being paid', async () => {
  const { person, booking } = await heldVip();
  provider.beforeAnswer = async () => {
    await expireHold(server, booking.id);
    await worker.container.bookings.closeExpired();
  };

  expect((await person.pay(booking.id)).json()).toMatchObject({ status: 'confirmed' });
});

test('cancelling returns the ticket; a paid booking cannot be cancelled', async () => {
  const { eventId, person, booking } = await heldVip();
  expect((await person.cancel(booking.id)).json()).toMatchObject({ status: 'cancelled' });
  expect((await countTickets(server, eventId)).held).toBe(0);
  expect((await person.pay(booking.id)).json().error.code).toBe('BOOKING_CLOSED');

  const again: BookingDetails = (await person.reserve([{ tier: 'VIP', quantity: 1 }])).json();
  await person.pay(again.id);
  expect((await person.cancel(again.id)).json().error.code).toBe('BOOKING_CLOSED');
});
