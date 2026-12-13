import { createHash, randomUUID } from 'node:crypto';
import type { BookingDetails, CreateBookingRequest, ShortageDetails } from '@tickets/shared';
import { type Pool, withTransaction } from '../db/pool.ts';
import { AppError } from '../errors.ts';
import { metrics } from '../lib/metrics.ts';
import type { BookingRef } from '../repositories/bookingRepository.ts';
import * as bookings from '../repositories/bookingRepository.ts';
import { findEvents, findPrices } from '../repositories/eventRepository.ts';

export interface ReserveInput {
  eventId: string;
  userId: string;
  idempotencyKey: string;
  items: CreateBookingRequest['items'];
}

export class BookingService {
  readonly #pool: Pool;
  readonly #holdSeconds: number;

  constructor(pool: Pool, holdSeconds: number) {
    this.#pool = pool;
    this.#holdSeconds = holdSeconds;
  }

  /**
   * Holds tickets for a buyer, all or nothing, in one short transaction.
   * Nothing slow (payments, Redis, HTTP) happens while the rows are locked.
   */
  async reserve(input: ReserveInput): Promise<{ booking: BookingDetails; replayed: boolean }> {
    const { eventId, userId, idempotencyKey } = input;
    const requestHash = hashItems(input.items);

    const created = await withTransaction(this.#pool, async (tx) => {
      const prices = await findPrices(tx, eventId);
      if (prices.size === 0) throw new AppError('NOT_FOUND', 'Event not found');

      const items = input.items.map((item) => {
        const unitPriceCents = prices.get(item.tier);
        if (unitPriceCents === undefined) {
          throw new AppError('NOT_FOUND', `This event has no ${item.tier} tickets`);
        }
        return { ...item, unitPriceCents };
      });

      const ref = { eventId, bookingId: randomUUID() };
      const inserted = await bookings.insertBooking(tx, {
        ...ref,
        userId,
        idempotencyKey,
        requestHash,
        items,
        totalCents: items.reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0),
        holdSeconds: this.#holdSeconds,
      });
      if (!inserted) return null;

      const short: ShortageDetails['shortages'] = [];
      for (const { tier, quantity } of items) {
        const claimed = await bookings.claimTickets(tx, ref, tier, quantity);
        if (claimed < quantity) short.push({ tier, requested: quantity, available: claimed });
      }
      // Throwing rolls everything back, including tiers that did have enough tickets.
      if (short.length > 0) throw new TicketShortage(short);
      return ref;
    }).catch(async (error) => {
      if (!(error instanceof TicketShortage)) throw error;
      metrics.bookings.inc({ outcome: 'shortage' });
      throw await this.#describeShortage(eventId, error.shortages);
    });

    if (created) {
      metrics.bookings.inc({ outcome: 'held' });
      return { booking: await this.get(created, userId), replayed: false };
    }

    const existing = await bookings.findBookingByKey(this.#pool, eventId, userId, idempotencyKey);
    if (!existing) throw new Error('Booking vanished after an idempotency conflict');
    if (existing.requestHash !== requestHash) {
      throw new AppError(
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different booking',
      );
    }
    metrics.bookings.inc({ outcome: 'replayed' });
    const ref = { eventId, bookingId: existing.bookingId };
    return { booking: await this.get(ref, userId), replayed: true };
  }

  async get(ref: BookingRef, userId: string): Promise<BookingDetails> {
    const booking = await bookings.findBooking(this.#pool, ref, userId);
    if (!booking) throw new AppError('NOT_FOUND', 'Booking not found');
    return booking;
  }

  async cancel(ref: BookingRef, userId: string): Promise<BookingDetails> {
    await withTransaction(this.#pool, async (tx) => {
      const booking = await bookings.lockBooking(tx, ref);
      if (!booking || booking.userId !== userId) {
        throw new AppError('NOT_FOUND', 'Booking not found');
      }
      if (booking.status === 'cancelled' || booking.status === 'expired') return;
      if (booking.status === 'confirmed') {
        throw new AppError('BOOKING_CLOSED', 'This booking is already paid');
      }
      const current = await bookings.findBooking(tx, ref, userId);
      if (current?.payment === 'processing') {
        throw new AppError('PAYMENT_IN_PROGRESS', 'A payment is still being processed');
      }
      await bookings.closeBooking(tx, ref, 'cancelled');
      metrics.bookings.inc({ outcome: 'cancelled' });
    });
    return this.get(ref, userId);
  }

  /** Housekeeping by the worker. Expired holds are already claimable without it. */
  async closeExpired(limit = 100): Promise<number> {
    return withTransaction(this.#pool, async (tx) => {
      const expired = await bookings.lockExpiredBookings(tx, limit);
      for (const ref of expired) await bookings.closeBooking(tx, ref, 'expired');
      metrics.bookings.inc({ outcome: 'expired' }, expired.length);
      return expired.length;
    });
  }

  async #describeShortage(eventId: string, shortages: ShortageDetails['shortages']) {
    const [event] = await findEvents(this.#pool, eventId);
    const details: ShortageDetails = {
      shortages: shortages.map((shortage) => {
        const tier = event?.tiers.find((t) => t.code === shortage.tier);
        // Never report enough tickets in the same breath as a shortage (see claimTickets).
        const available = Math.min(tier?.available ?? 0, shortage.requested - 1);
        return { ...shortage, available };
      }),
    };
    return new AppError('NOT_ENOUGH_TICKETS', 'Not enough tickets left', details);
  }
}

/** Internal signal that rolls the reservation back. Callers see NOT_ENOUGH_TICKETS. */
class TicketShortage extends Error {
  readonly shortages: ShortageDetails['shortages'];

  constructor(shortages: ShortageDetails['shortages']) {
    super('Not enough tickets');
    this.shortages = shortages;
  }
}

function hashItems(items: CreateBookingRequest['items']): string {
  const sorted = items.map((item) => `${item.tier}:${item.quantity}`).sort();
  return createHash('sha256').update(sorted.join(',')).digest('hex');
}
