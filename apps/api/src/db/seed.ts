import type { TierCode } from '@tickets/shared';
import { type Pool, withTransaction } from './pool.ts';

export const DEMO_EVENT_ID = 'paper-comets-lisbon-2027';

export type Inventory = Record<TierCode, number>;
export const DEMO_INVENTORY: Inventory = { VIP: 20, FRONT_ROW: 50, GA: 500 };

const TIERS: { code: TierCode; name: string; description: string; priceCents: number }[] = [
  {
    code: 'VIP',
    name: 'VIP',
    description: 'Balcony seat, early entry and a signed tour print',
    priceCents: 100_00,
  },
  {
    code: 'FRONT_ROW',
    name: 'Front Row',
    description: 'Standing spot right at the stage barrier',
    priceCents: 50_00,
  },
  {
    code: 'GA',
    name: 'General Admission',
    description: 'Standing room on the main floor',
    priceCents: 10_00,
  },
];

/** Creates the event and its tickets. Running it again changes nothing. */
export async function seedEvent(
  pool: Pool,
  eventId = DEMO_EVENT_ID,
  inventory = DEMO_INVENTORY,
): Promise<void> {
  await withTransaction(pool, async (tx) => {
    await tx.query(
      `INSERT INTO events (id, artist, tour, venue, city, time_zone, starts_at)
       VALUES ($1, 'Paper Comets', 'Slow Orbit Tour', 'Tidewater Hall', 'Lisbon', 'Europe/Lisbon',
               '2027-05-22T19:30:00+01:00')
       ON CONFLICT DO NOTHING`,
      [eventId],
    );
    for (const [index, tier] of TIERS.entries()) {
      await tx.query(
        `INSERT INTO tiers (event_id, code, name, description, price_cents, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [eventId, tier.code, tier.name, tier.description, tier.priceCents, index],
      );
      await tx.query(
        `INSERT INTO tickets (event_id, tier_code, number)
         SELECT $1, $2, generate_series(1, $3::int) ON CONFLICT DO NOTHING`,
        [eventId, tier.code, inventory[tier.code]],
      );
    }
  });
}
