import { randomUUID } from 'node:crypto';
import type { PaymentSimulation } from '@tickets/shared';
import { type Pool, withTransaction } from '../db/pool.ts';
import { AppError } from '../errors.ts';
import type { Logger } from '../lib/logger.ts';
import { metrics } from '../lib/metrics.ts';
import {
  type BookingRef,
  closeBooking,
  lockBooking,
  sellHeldTickets,
  setBookingStatus,
} from '../repositories/bookingRepository.ts';
import {
  insertPayment,
  leaseUnfinishedPayments,
  type Payment,
  transitionPayment,
} from '../repositories/paymentRepository.ts';
import type { PaymentProvider } from './paymentProvider.ts';

/** How long one process may work on a payment before the recovery worker steps in. */
const LEASE_SECONDS = 10;

/**
 * Payment states:
 *
 *   processing ──► declined
 *       │
 *       ├──► capture_pending ──► captured     tickets sold, then money taken
 *       └──► void_pending ─────► voided       tickets lost, money never taken
 *
 * The next state is saved before each provider call, and every provider call can be repeated.
 * Whatever point a crash happens at, the worker can pick the payment up and finish it.
 */
export class PaymentService {
  readonly #pool: Pool;
  readonly #provider: PaymentProvider;
  readonly #log: Logger;

  constructor(pool: Pool, provider: PaymentProvider, log: Logger) {
    this.#pool = pool;
    this.#provider = provider;
    this.#log = log;
  }

  /** Attempts to pay. The result is read from the booking afterwards. */
  async pay(ref: BookingRef, userId: string, simulate: PaymentSimulation): Promise<void> {
    const payment = await this.#begin(ref, userId);
    if (!payment) return; // Already paid, so there is nothing left to do.

    // No transaction is open here: a slow provider must not hold locks or database connections.
    let result: Awaited<ReturnType<PaymentProvider['authorize']>>;
    try {
      result = await this.#provider.authorize(payment.id, payment.amountCents, simulate);
    } catch (error) {
      // A timeout does not mean the payment failed: it may have gone through. Guessing could
      // charge the buyer for nothing, so the payment stays `processing` and the worker asks.
      this.#log.warn({ err: error, paymentId: payment.id }, 'payment outcome unknown');
      metrics.payments.inc({ outcome: 'unknown' });
      return;
    }
    await this.#applyResult(payment, result);
  }

  /** Called by the worker. Returns how many unfinished payments it picked up. */
  async recoverUnfinished(limit = 20): Promise<number> {
    const payments = await leaseUnfinishedPayments(this.#pool, limit, LEASE_SECONDS);
    for (const payment of payments) {
      try {
        await this.#recover(payment);
        this.#log.info({ paymentId: payment.id, was: payment.status }, 'payment recovered');
        metrics.payments.inc({ outcome: 'recovered' });
      } catch (error) {
        // The lease runs out and the payment is tried again.
        this.#log.warn({ err: error, paymentId: payment.id }, 'payment recovery failed');
      }
    }
    return payments.length;
  }

  async #begin(ref: BookingRef, userId: string): Promise<Payment | null> {
    return withTransaction(this.#pool, async (tx) => {
      const booking = await lockBooking(tx, ref);
      if (!booking || booking.userId !== userId) {
        throw new AppError('NOT_FOUND', 'Booking not found');
      }
      if (booking.status === 'confirmed') return null;
      if (booking.status === 'cancelled') {
        throw new AppError('BOOKING_CLOSED', 'This booking was cancelled');
      }
      const payment = await insertPayment(tx, {
        ...ref,
        id: randomUUID(),
        amountCents: booking.totalCents,
        leaseSeconds: LEASE_SECONDS,
      });
      if (!payment) {
        throw new AppError('PAYMENT_IN_PROGRESS', 'A payment is already being processed');
      }
      // Checked after the insert so that a payment in flight is reported as such. Throwing undoes it.
      if (booking.status === 'expired' || booking.holdExpired) {
        throw new AppError('HOLD_EXPIRED', 'The hold on these tickets has expired');
      }
      return payment;
    });
  }

  async #applyResult(payment: Payment, result: string): Promise<void> {
    switch (result) {
      case 'authorized':
      case 'captured':
        return this.#settle(payment);
      case 'declined':
      case 'voided':
        if (await transitionPayment(this.#pool, payment.id, 'processing', result)) {
          metrics.payments.inc({ outcome: result });
        }
        return;
      default:
        throw new Error(`Unexpected payment status: ${result}`);
    }
  }

  /**
   * The money is reserved. Sell the tickets if the buyer still owns them, otherwise give the
   * money back. One transaction decides both, so "paid" and "sold" cannot disagree.
   */
  async #settle(payment: Payment): Promise<void> {
    const next = await withTransaction(this.#pool, async (tx) => {
      const booking = await lockBooking(tx, payment);
      const sold = booking?.status === 'pending' && (await sellHeldTickets(tx, payment));
      const status = sold ? 'capture_pending' : 'void_pending';

      if (!(await transitionPayment(tx, payment.id, 'processing', status))) {
        throw new PaymentAlreadySettled();
      }
      if (sold) await setBookingStatus(tx, payment, 'confirmed');
      else if (booking?.status === 'pending') await closeBooking(tx, payment, 'expired');
      return status;
    }).catch((error) => {
      if (error instanceof PaymentAlreadySettled) return null;
      throw error;
    });
    if (!next) return;

    metrics.bookings.inc({ outcome: next === 'capture_pending' ? 'confirmed' : 'lost_hold' });
    try {
      await this.#finish({ ...payment, status: next });
    } catch (error) {
      // The decision is saved, so the buyer already has an answer. The worker retries this call.
      this.#log.warn({ err: error, paymentId: payment.id }, 'finishing payment failed');
    }
  }

  /** Tells the provider what we decided. */
  async #finish(payment: Payment): Promise<void> {
    if (payment.status === 'capture_pending') {
      await this.#provider.capture(payment.id);
      await transitionPayment(this.#pool, payment.id, 'capture_pending', 'captured');
      metrics.payments.inc({ outcome: 'captured' });
    } else {
      await this.#provider.void(payment.id);
      await transitionPayment(this.#pool, payment.id, 'void_pending', 'voided');
      metrics.payments.inc({ outcome: 'voided' });
    }
  }

  async #recover(payment: Payment): Promise<void> {
    if (payment.status !== 'processing') return this.#finish(payment);

    const status = await this.#provider.getStatus(payment.id);
    if (status !== 'not_found') return this.#applyResult(payment, status);

    // The request never arrived. Voiding blocks it in case it is still on its way, so the buyer
    // can safely try again with a new payment.
    await this.#provider.void(payment.id);
    await this.#applyResult(payment, 'voided');
  }
}

/** Rolls back a settlement that another process completed first. */
class PaymentAlreadySettled extends Error {}
