import { type EventDetails, type TicketSummary, type TierCode, ticketLabel } from '@tickets/shared';
import type { Queryable } from '../db/pool.ts';

/**
 * An expired hold counts as available everywhere, so correctness never depends on how quickly
 * the cleanup worker runs. Keep this in step with `claimTickets`.
 */
export const IS_CLAIMABLE = `(status = 'available' OR (status = 'held' AND hold_expires_at <= now()))`;

interface EventRow {
  id: string;
  artist: string;
  tour: string;
  genre: string;
  venue: string;
  city: string;
  time_zone: string;
  image_url: string;
  starts_at: Date;
  tiers: EventDetails['tiers'];
}

export async function findEvents(db: Queryable, eventId?: string): Promise<EventDetails[]> {
  const { rows } = await db.query<EventRow>(
    `SELECT e.*, (
       SELECT json_agg(json_build_object(
                'code', t.code, 'name', t.name, 'description', t.description,
                'priceCents', t.price_cents, 'total', c.total, 'available', c.available
              ) ORDER BY t.sort_order)
       FROM tiers t
       JOIN (SELECT tier_code, count(*)::int AS total,
                    (count(*) FILTER (WHERE ${IS_CLAIMABLE}))::int AS available
             FROM tickets WHERE event_id = e.id GROUP BY tier_code) c ON c.tier_code = t.code
       WHERE t.event_id = e.id
     ) AS tiers
     FROM events e
     WHERE $1::text IS NULL OR e.id = $1
     ORDER BY e.starts_at`,
    [eventId ?? null],
  );
  return rows.map(({ time_zone, image_url, starts_at, tiers, ...event }) => ({
    ...event,
    timeZone: time_zone,
    imageUrl: image_url,
    startsAt: starts_at.toISOString(),
    tiers: tiers ?? [],
  }));
}

export async function findTickets(db: Queryable, eventId: string): Promise<TicketSummary[]> {
  const { rows } = await db.query<{
    tier_code: TierCode;
    number: number;
    status: TicketSummary['status'];
  }>(
    `SELECT tier_code, number, CASE WHEN ${IS_CLAIMABLE} THEN 'available' ELSE status END AS status
     FROM tickets WHERE event_id = $1 ORDER BY tier_code, number`,
    [eventId],
  );
  return rows.map((row) => ({
    tier: row.tier_code,
    label: ticketLabel(row.tier_code, row.number),
    status: row.status,
  }));
}

export async function findPrices(db: Queryable, eventId: string): Promise<Map<TierCode, number>> {
  const { rows } = await db.query<{ code: TierCode; price_cents: number }>(
    'SELECT code, price_cents FROM tiers WHERE event_id = $1',
    [eventId],
  );
  return new Map(rows.map((row) => [row.code, row.price_cents]));
}
