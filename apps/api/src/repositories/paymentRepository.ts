import type { PaymentStatus } from '@tickets/shared';
import type { Queryable, Tx } from '../db/pool.ts';
import type { BookingRef } from './bookingRepository.ts';

export interface Payment extends BookingRef {
  id: string;
  amountCents: number;
  status: PaymentStatus;
}

const COLUMNS = `id, event_id AS "eventId", booking_id AS "bookingId",
                 amount_cents AS "amountCents", status`;

/** Returns null when the booking already has a live payment (see payments_one_live_per_booking). */
export async function insertPayment(
  tx: Tx,
  payment: BookingRef & { id: string; amountCents: number; leaseSeconds: number },
): Promise<Payment | null> {
  const { rows } = await tx.query<Payment>(
    `INSERT INTO payments (id, event_id, booking_id, amount_cents, lease_until)
     VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))
     ON CONFLICT DO NOTHING
     RETURNING ${COLUMNS}`,
    [payment.id, payment.eventId, payment.bookingId, payment.amountCents, payment.leaseSeconds],
  );
  return rows[0] ?? null;
}

/**
 * Moves a payment from one state to the next. Returns false when it is no longer in `from`,
 * meaning another process handled it first.
 */
export async function transitionPayment(
  db: Queryable,
  id: string,
  from: PaymentStatus,
  to: PaymentStatus,
): Promise<boolean> {
  const { rowCount } = await db.query(
    'UPDATE payments SET status = $3 WHERE id = $1 AND status = $2',
    [id, from, to],
  );
  return rowCount === 1;
}

/**
 * Hands unfinished payments to one worker. Taking a lease instead of keeping a row lock means no
 * transaction stays open while the worker talks to the provider. If the worker dies, the lease
 * runs out and another worker takes over.
 */
export async function leaseUnfinishedPayments(
  db: Queryable,
  limit: number,
  leaseSeconds: number,
): Promise<Payment[]> {
  const { rows } = await db.query<Payment>(
    `UPDATE payments SET lease_until = now() + make_interval(secs => $2)
     WHERE id IN (
       SELECT id FROM payments
       WHERE status IN ('processing', 'capture_pending', 'void_pending') AND lease_until <= now()
       ORDER BY lease_until LIMIT $1
       FOR UPDATE SKIP LOCKED)
     RETURNING ${COLUMNS}`,
    [limit, leaseSeconds],
  );
  return rows;
}
