import type { TierCode } from '@tickets/shared';
import { type Pool, withTransaction } from './pool.ts';

export type Inventory = Record<TierCode, number>;

export interface SeedEvent {
  id: string;
  artist: string;
  tour: string;
  genre: string;
  venue: string;
  city: string;
  timeZone: string;
  startsAt: string;
  image: string;
  inventory: Inventory;
}

const seats = (VIP: number, FRONT_ROW: number, GA: number): Inventory => ({ VIP, FRONT_ROW, GA });

/** Fictional artists and venues. The first one is used by the demo scripts and browser tests. */
export const DEMO_EVENTS: [SeedEvent, ...SeedEvent[]] = [
  {
    id: 'paper-comets-lisbon-2027',
    artist: 'Paper Comets',
    tour: 'Slow Orbit Tour',
    genre: 'Indie rock',
    venue: 'Tidewater Hall',
    city: 'Lisbon',
    timeZone: 'Europe/Lisbon',
    startsAt: '2027-05-22T19:30:00+01:00',
    image: 'paper-comets',
    inventory: seats(20, 50, 500),
  },
  {
    id: 'neon-orchard-sao-paulo-2027',
    artist: 'Neon Orchard',
    tour: 'Afterglow Live',
    genre: 'Electronic',
    venue: 'Pavilhão Aurora',
    city: 'São Paulo',
    timeZone: 'America/Sao_Paulo',
    startsAt: '2027-03-13T21:00:00-03:00',
    image: 'neon-orchard',
    inventory: seats(24, 60, 600),
  },
  {
    id: 'ines-calloway-london-2027',
    artist: 'Ines Calloway',
    tour: 'Songs for the Last Train',
    genre: 'Soul',
    venue: 'The Copper Room',
    city: 'London',
    timeZone: 'Europe/London',
    startsAt: '2027-02-19T20:00:00+00:00',
    image: 'ines-calloway',
    inventory: seats(12, 30, 150),
  },
  {
    id: 'red-monsoon-mumbai-2027',
    artist: 'Red Monsoon',
    tour: 'Thunder Season',
    genre: 'Rock',
    venue: 'Harbour Grounds',
    city: 'Mumbai',
    timeZone: 'Asia/Kolkata',
    startsAt: '2027-02-27T19:00:00+05:30',
    image: 'red-monsoon',
    inventory: seats(20, 60, 560),
  },
  {
    id: 'marlow-finch-berlin-2027',
    artist: 'Marlow Finch',
    tour: 'All Night Long',
    genre: 'House',
    venue: 'Halle Neun',
    city: 'Berlin',
    timeZone: 'Europe/Berlin',
    startsAt: '2027-04-10T23:00:00+02:00',
    image: 'marlow-finch',
    inventory: seats(10, 30, 240),
  },
  {
    id: 'brass-harbour-new-york-2027',
    artist: 'Brass Harbour',
    tour: 'Blue Hour Sessions',
    genre: 'Jazz',
    venue: 'Lantern Theatre',
    city: 'New York',
    timeZone: 'America/New_York',
    startsAt: '2027-04-16T19:30:00-04:00',
    image: 'brass-harbour',
    inventory: seats(16, 40, 180),
  },
  {
    id: 'kite-season-tokyo-2027',
    artist: 'Kite Season',
    tour: 'Long Way Up',
    genre: 'Folk pop',
    venue: 'Bayside Park Stage',
    city: 'Tokyo',
    timeZone: 'Asia/Tokyo',
    startsAt: '2027-05-01T17:30:00+09:00',
    image: 'kite-season',
    inventory: seats(18, 44, 400),
  },
  {
    id: 'the-night-ferry-sydney-2027',
    artist: 'The Night Ferry',
    tour: 'Southern Lights',
    genre: 'Post-rock',
    venue: 'Wharf 11',
    city: 'Sydney',
    timeZone: 'Australia/Sydney',
    startsAt: '2027-06-05T20:00:00+10:00',
    image: 'night-ferry',
    inventory: seats(14, 40, 320),
  },
];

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

/** Creates or updates the event and adds missing tickets. Existing tickets are left alone. */
export async function seedEvent(pool: Pool, event: SeedEvent): Promise<void> {
  await withTransaction(pool, async (tx) => {
    await tx.query(
      `INSERT INTO events
         (id, artist, tour, genre, venue, city, time_zone, starts_at, image_url)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO UPDATE SET
         artist = excluded.artist, tour = excluded.tour, genre = excluded.genre,
         venue = excluded.venue, city = excluded.city, time_zone = excluded.time_zone,
         starts_at = excluded.starts_at, image_url = excluded.image_url`,
      [
        event.id,
        event.artist,
        event.tour,
        event.genre,
        event.venue,
        event.city,
        event.timeZone,
        event.startsAt,
        `/photos/${event.image}.jpg`,
      ],
    );
    for (const [index, tier] of TIERS.entries()) {
      await tx.query(
        `INSERT INTO tiers (event_id, code, name, description, price_cents, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
        [event.id, tier.code, tier.name, tier.description, tier.priceCents, index],
      );
      await tx.query(
        `INSERT INTO tickets (event_id, tier_code, number)
         SELECT $1, $2, generate_series(1, $3::int) ON CONFLICT DO NOTHING`,
        [event.id, tier.code, event.inventory[tier.code]],
      );
    }
  });
}
