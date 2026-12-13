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

/** Real Nepali bands, but invented concerts and venues. The first one is used by the demo scripts and browser tests. */
export const DEMO_EVENTS: [SeedEvent, ...SeedEvent[]] = [
  {
    id: 'nepathya-lisbon-2027',
    artist: 'Nepathya',
    tour: 'Live in Lisbon',
    genre: 'Folk rock',
    venue: 'Tidewater Hall',
    city: 'Lisbon',
    timeZone: 'Europe/Lisbon',
    startsAt: '2027-05-22T19:30:00+01:00',
    image: 'crowd',
    inventory: seats(20, 50, 500),
  },
  {
    id: '1974-ad-sao-paulo-2027',
    artist: '1974 AD',
    tour: 'Live in São Paulo',
    genre: 'Rock',
    venue: 'Pavilhão Aurora',
    city: 'São Paulo',
    timeZone: 'America/Sao_Paulo',
    startsAt: '2027-03-13T21:00:00-03:00',
    image: 'lights',
    inventory: seats(24, 60, 600),
  },
  {
    id: 'mukti-and-revival-london-2027',
    artist: 'Mukti and Revival',
    tour: 'Live in London',
    genre: 'Blues',
    venue: 'The Copper Room',
    city: 'London',
    timeZone: 'Europe/London',
    startsAt: '2027-02-19T20:00:00+00:00',
    image: 'microphone',
    inventory: seats(12, 30, 150),
  },
  {
    id: 'cobweb-mumbai-2027',
    artist: 'Cobweb',
    tour: 'Live in Mumbai',
    genre: 'Hard rock',
    venue: 'Harbour Grounds',
    city: 'Mumbai',
    timeZone: 'Asia/Kolkata',
    startsAt: '2027-02-27T19:00:00+05:30',
    image: 'golden-stage',
    inventory: seats(20, 60, 560),
  },
  {
    id: 'albatross-berlin-2027',
    artist: 'Albatross',
    tour: 'Live in Berlin',
    genre: 'Rock',
    venue: 'Halle Neun',
    city: 'Berlin',
    timeZone: 'Europe/Berlin',
    startsAt: '2027-04-10T23:00:00+02:00',
    image: 'heart-hands',
    inventory: seats(10, 30, 240),
  },
  {
    id: 'cadenza-collective-new-york-2027',
    artist: 'Cadenza Collective',
    tour: 'Live in New York',
    genre: 'Jazz',
    venue: 'Lantern Theatre',
    city: 'New York',
    timeZone: 'America/New_York',
    startsAt: '2027-04-16T19:30:00-04:00',
    image: 'saxophone',
    inventory: seats(16, 40, 180),
  },
  {
    id: 'kutumba-tokyo-2027',
    artist: 'Kutumba',
    tour: 'Live in Tokyo',
    genre: 'Folk',
    venue: 'Bayside Park Stage',
    city: 'Tokyo',
    timeZone: 'Asia/Tokyo',
    startsAt: '2027-05-01T17:30:00+09:00',
    image: 'festival',
    inventory: seats(18, 44, 400),
  },
  {
    id: 'the-edge-band-sydney-2027',
    artist: 'The Edge Band',
    tour: 'Live in Sydney',
    genre: 'Pop rock',
    venue: 'Wharf 11',
    city: 'Sydney',
    timeZone: 'Australia/Sydney',
    startsAt: '2027-06-05T20:00:00+10:00',
    image: 'confetti',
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
