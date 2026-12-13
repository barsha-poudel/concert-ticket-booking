import {
  type BookingDetails,
  type BookingStatus,
  type PaymentStatus,
  type TierCode,
  ticketLabel,
} from '@tickets/shared';
import type { Queryable, Tx } from '../db/pool.ts';

/** Bookings are addressed by event first, because the event decides which database holds them. */
export interface BookingRef {
  eventId: string;
  bookingId: string;
}

export interface NewBooking extends BookingRef {
  userId: string;
  idempotencyKey: string;
  requestHash: string;
  totalCents: number;
  holdSeconds: number;
  items: { tier: TierCode; quantity: number; unitPriceCents: number }[];
}

/**
 * Returns false when this user already sent a request with the same idempotency key.
 *
 * If that request is still running, the unique index makes this INSERT wait for it. So two
 * identical requests arriving together also end up with a single booking.
 */
export async function insertBooking(tx: Tx, booking: NewBooking): Promise<boolean> {
  const { rowCount } = await tx.query(
    `INSERT INTO bookings
       (event_id, id, user_id, total_cents, hold_expires_at, idempotency_key, request_hash)
     VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5), $6, $7)
     ON CONFLICT (event_id, user_id, idempotency_key) DO NOTHING`,
    [
      booking.eventId,
      booking.bookingId,
      booking.userId,
      booking.totalCents,
      booking.holdSeconds,
      booking.idempotencyKey,
      booking.requestHash,
    ],
  );
  if (rowCount === 0) return false;

  await tx.query(
    `INSERT INTO booking_items (event_id, booking_id, tier_code, quantity, unit_price_cents)
     SELECT $1, $2, * FROM unnest($3::text[], $4::smallint[], $5::int[])`,
    [
      booking.eventId,
      booking.bookingId,
      booking.items.map((item) => item.tier),
      booking.items.map((item) => item.quantity),
      booking.items.map((item) => item.unitPriceCents),
    ],
  );
  return true;
}

/**
 * THE CRITICAL STEP: this is where double-booking is prevented.
 *
 *  - FOR UPDATE locks each chosen row until this transaction commits or rolls back. No other
 *    transaction, on any server, can claim those tickets in the meantime.
 *  - SKIP LOCKED makes competing buyers move on to the next free ticket instead of waiting in
 *    line for the same one. Nobody waits for a ticket lock here, so claims cannot deadlock.
 *  - After taking a lock, Postgres checks the WHERE clause again against the latest committed
 *    row. A ticket sold a moment ago is therefore dropped, never claimed twice.
 *
 * Free tickets are taken first, then tickets whose hold ran out. They are separate queries so that
 * each one reads just the rows it needs from its own index, however large the event is.
 *
 * Returns how many tickets were claimed, which can be fewer than requested. The caller must then
 * roll back. A competing transaction may roll back too, so a shortage can occasionally be
 * reported too early. That is a retry for the buyer, never an oversold ticket.
 */
export async function claimTickets(
  tx: Tx,
  ref: BookingRef,
  tier: TierCode,
  quantity: number,
): Promise<number> {
  const free = await claimWhere(tx, ref, tier, quantity, FREE);
  if (free === quantity) return free;
  return free + (await claimWhere(tx, ref, tier, quantity - free, EXPIRED_HOLD));
}

const FREE = `status = 'available' ORDER BY number`;
const EXPIRED_HOLD = `status = 'held' AND hold_expires_at <= now() ORDER BY hold_expires_at`;

async function claimWhere(
  tx: Tx,
  { eventId, bookingId }: BookingRef,
  tier: TierCode,
  quantity: number,
  source: typeof FREE | typeof EXPIRED_HOLD,
): Promise<number> {
  // MATERIALIZED makes sure the locking query runs exactly once.
  const { rowCount } = await tx.query(
    `WITH picked AS MATERIALIZED (
       SELECT number FROM tickets
       WHERE event_id = $1 AND tier_code = $2 AND ${source}
       LIMIT $3
       FOR UPDATE SKIP LOCKED
     )
     UPDATE tickets t
     SET status = 'held', booking_id = b.id, hold_expires_at = b.hold_expires_at
     FROM picked, bookings b
     WHERE t.event_id = $1 AND t.tier_code = $2 AND t.number = picked.number
       AND b.event_id = $1 AND b.id = $4`,
    [eventId, tier, quantity, bookingId],
  );
  return rowCount ?? 0;
}

/**
 * Turns this booking's held tickets into sold ones, but only if it still owns all of them.
 *
 * If a hold ran out and another buyer took a ticket, that row now has their booking_id and does
 * not match. Holds that ran out but were not taken are still honoured: the buyer has paid, and
 * nobody else is affected.
 */
export async function sellHeldTickets(tx: Tx, ref: BookingRef): Promise<boolean> {
  const params = [ref.eventId, ref.bookingId];
  const held = await tx.query(
    `SELECT 1 FROM tickets
     WHERE event_id = $1 AND booking_id = $2 AND status = 'held'
     ORDER BY tier_code, number FOR UPDATE`,
    params,
  );
  const expected = await tx.query<{ total: number }>(
    `SELECT sum(quantity)::int AS total FROM booking_items
     WHERE event_id = $1 AND booking_id = $2`,
    params,
  );
  if (held.rowCount !== expected.rows[0]?.total) return false;

  await tx.query(
    `UPDATE tickets SET status = 'sold', hold_expires_at = NULL
     WHERE event_id = $1 AND booking_id = $2 AND status = 'held'`,
    params,
  );
  return true;
}

/** Closes a booking that will not be paid and returns the tickets it still owns. */
export async function closeBooking(
  tx: Tx,
  { eventId, bookingId }: BookingRef,
  status: 'cancelled' | 'expired',
): Promise<void> {
  await setBookingStatus(tx, { eventId, bookingId }, status);
  await tx.query(
    `UPDATE tickets SET status = 'available', booking_id = NULL, hold_expires_at = NULL
     WHERE event_id = $1 AND booking_id = $2 AND status = 'held'`,
    [eventId, bookingId],
  );
}

export async function setBookingStatus(
  tx: Tx,
  { eventId, bookingId }: BookingRef,
  status: BookingStatus,
): Promise<void> {
  await tx.query('UPDATE bookings SET status = $3 WHERE event_id = $1 AND id = $2', [
    eventId,
    bookingId,
    status,
  ]);
}

export interface LockedBooking {
  userId: string;
  status: BookingStatus;
  totalCents: number;
  holdExpired: boolean;
}

/**
 * Every change to an existing booking (pay, confirm, cancel, expire) takes this lock first, so
 * they run one after the other. Always in the order booking, payment, tickets: no deadlocks.
 */
export async function lockBooking(
  tx: Tx,
  { eventId, bookingId }: BookingRef,
): Promise<LockedBooking | null> {
  const { rows } = await tx.query<LockedBooking>(
    `SELECT user_id AS "userId", status, total_cents AS "totalCents",
            hold_expires_at <= now() AS "holdExpired"
     FROM bookings WHERE event_id = $1 AND id = $2 FOR UPDATE`,
    [eventId, bookingId],
  );
  return rows[0] ?? null;
}

/** Bookings being paid for are left to the payment flow, which knows how to finish them. */
export async function lockExpiredBookings(tx: Tx, limit: number): Promise<BookingRef[]> {
  const { rows } = await tx.query<BookingRef>(
    `SELECT event_id AS "eventId", id AS "bookingId" FROM bookings b
     WHERE status = 'pending' AND hold_expires_at <= now()
       AND NOT EXISTS (
         SELECT 1 FROM payments p
         WHERE p.event_id = b.event_id AND p.booking_id = b.id
           AND p.status IN ('processing', 'capture_pending', 'void_pending'))
     ORDER BY hold_expires_at LIMIT $1
     FOR UPDATE SKIP LOCKED`,
    [limit],
  );
  return rows;
}

export async function findBookingByKey(
  db: Queryable,
  eventId: string,
  userId: string,
  idempotencyKey: string,
): Promise<{ bookingId: string; requestHash: string } | null> {
  const { rows } = await db.query<{ bookingId: string; requestHash: string }>(
    `SELECT id AS "bookingId", request_hash AS "requestHash" FROM bookings
     WHERE event_id = $1 AND user_id = $2 AND idempotency_key = $3`,
    [eventId, userId, idempotencyKey],
  );
  return rows[0] ?? null;
}

interface BookingRow {
  id: string;
  event_id: string;
  status: BookingStatus;
  total_cents: number;
  hold_expires_at: Date;
  seconds_left: number;
  payment: PaymentStatus | null;
  items: BookingDetails['items'];
  tickets: { tier: TierCode; number: number }[] | null;
}

const SELECT_BOOKING = `
  SELECT b.id, b.event_id, b.status, b.total_cents, b.hold_expires_at,
         greatest(0, ceil(extract(epoch FROM b.hold_expires_at - now())))::int AS seconds_left,
         (SELECT p.status FROM payments p
          WHERE p.event_id = b.event_id AND p.booking_id = b.id
          ORDER BY p.created_at DESC LIMIT 1) AS payment,
         (SELECT json_agg(json_build_object('tier', i.tier_code, 'quantity', i.quantity,
                                            'unitPriceCents', i.unit_price_cents)
                          ORDER BY i.unit_price_cents DESC)
          FROM booking_items i
          WHERE i.event_id = b.event_id AND i.booking_id = b.id) AS items,
         (SELECT json_agg(json_build_object('tier', t.tier_code, 'number', t.number)
                          ORDER BY i.unit_price_cents DESC, t.number)
          FROM tickets t
          JOIN booking_items i USING (event_id, booking_id, tier_code)
          WHERE t.event_id = b.event_id AND t.booking_id = b.id) AS tickets
  FROM bookings b`;

export async function findBooking(
  db: Queryable,
  { eventId, bookingId }: BookingRef,
  userId: string,
): Promise<BookingDetails | null> {
  const { rows } = await db.query<BookingRow>(
    `${SELECT_BOOKING} WHERE b.event_id = $1 AND b.id = $2 AND b.user_id = $3`,
    [eventId, bookingId, userId],
  );
  return rows[0] ? toBookingDetails(rows[0]) : null;
}

/**
 * A buyer's paid bookings and current holds, newest first. This is the one query that spans
 * events. Once events are sharded, it needs its own copy of the data, kept per user.
 */
export async function findBookingsOfUser(db: Queryable, userId: string): Promise<BookingDetails[]> {
  const { rows } = await db.query<BookingRow>(
    `${SELECT_BOOKING}
     WHERE b.user_id = $1 AND b.status IN ('pending', 'confirmed')
     ORDER BY b.created_at DESC LIMIT 50`,
    [userId],
  );
  return rows.map(toBookingDetails).filter((booking) => booking.status !== 'expired');
}

function toBookingDetails(row: BookingRow): BookingDetails {
  // The worker may not have closed an expired booking yet, so report what is already true.
  const beingPaid = row.payment === 'processing' || row.payment === 'void_pending';
  const expired = row.status === 'pending' && row.seconds_left === 0 && !beingPaid;
  return {
    id: row.id,
    eventId: row.event_id,
    status: expired ? 'expired' : row.status,
    items: row.items,
    tickets: expired ? [] : (row.tickets ?? []).map((t) => ticketLabel(t.tier, t.number)),
    totalCents: row.total_cents,
    holdExpiresAt: row.hold_expires_at.toISOString(),
    holdSecondsLeft: row.status === 'pending' ? row.seconds_left : 0,
    payment: row.payment,
  };
}
