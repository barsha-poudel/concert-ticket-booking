import { createBookingSchema, payBookingSchema } from '@tickets/shared/schemas';
import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.ts';
import {
  bookingParams,
  eventParams,
  parse,
  requireIdempotencyKey,
  requireUser,
} from '../lib/http.ts';

export function bookingRoutes(app: FastifyInstance, deps: AppDeps): void {
  const { bookings, payments, waitingRoom, rateLimit } = deps;

  app.post('/api/events/:eventId/bookings', async (request, reply) => {
    const { eventId } = parse(eventParams, request.params);
    const { items } = parse(createBookingSchema, request.body);
    const userId = requireUser(request);
    const idempotencyKey = requireIdempotencyKey(request);
    waitingRoom.assertPass(eventId, userId, request.headers['x-admission-pass']?.toString());
    await rateLimit('book', userId);

    const { booking, replayed } = await bookings.reserve({
      eventId,
      userId,
      idempotencyKey,
      items,
    });
    reply.code(replayed ? 200 : 201);
    return booking;
  });

  app.get('/api/bookings', async (request) => {
    return { bookings: await bookings.listForUser(requireUser(request)) };
  });

  app.get('/api/events/:eventId/bookings/:bookingId', async (request) => {
    return bookings.get(parse(bookingParams, request.params), requireUser(request));
  });

  app.delete('/api/events/:eventId/bookings/:bookingId', async (request) => {
    return bookings.cancel(parse(bookingParams, request.params), requireUser(request));
  });

  // The answer is the booking itself: confirmed, still pending after a decline, or expired.
  // 202 means the provider did not answer in time and the result will appear on the booking.
  app.post('/api/events/:eventId/bookings/:bookingId/payment', async (request, reply) => {
    const ref = parse(bookingParams, request.params);
    const { simulate } = parse(payBookingSchema, request.body ?? {});
    const userId = requireUser(request);
    await rateLimit('pay', userId);

    await payments.pay(ref, userId, simulate);
    const booking = await bookings.get(ref, userId);
    reply.code(booking.payment === 'processing' ? 202 : 200);
    return booking;
  });
}
