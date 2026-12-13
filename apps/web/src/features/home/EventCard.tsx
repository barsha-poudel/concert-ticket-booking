import type { EventDetails } from '@tickets/shared';
import { Link } from 'react-router';
import { LocalTime } from '../../components/LocalTime.tsx';
import { dateParts, formatPrice, formatTime, plural } from '../../lib/format.ts';

export function EventCard({ event }: { event: EventDetails }) {
  const { month, day } = dateParts(event.startsAt, event.timeZone);
  const left = event.tiers.reduce((sum, tier) => sum + tier.available, 0);
  const total = event.tiers.reduce((sum, tier) => sum + tier.total, 0);
  const from = Math.min(...event.tiers.filter((t) => t.available > 0).map((t) => t.priceCents));

  return (
    <li className="group relative">
      <div className="relative aspect-3/2 overflow-hidden rounded-lg bg-night">
        <img
          src={event.imageUrl}
          alt=""
          loading="lazy"
          className="size-full object-cover transition-transform duration-300 group-hover:scale-104 motion-reduce:transition-none"
        />
        <p className="absolute bottom-3 left-3 rounded-md bg-white px-3 py-1.5 text-center text-ink">
          <span className="block text-sm leading-tight font-bold text-brand">{month}</span>
          <span className="billing block text-2xl leading-none">{day}</span>
        </p>
      </div>
      <p className="mt-3 text-sm text-mute">{event.genre}</p>
      <h3 className="billing text-2xl">
        {/* The link covers the whole card. */}
        <Link
          to={`/events/${event.id}`}
          className="underline-offset-4 group-hover:underline after:absolute after:inset-0"
        >
          {event.artist}
        </Link>
      </h3>
      <p className="mt-1">
        {event.venue}, {event.city}
      </p>
      <p className="text-mute">
        Starts {formatTime(event.startsAt, event.timeZone)}
        <LocalTime event={event} short />
      </p>
      <p className="mt-2 font-bold">
        {left === 0 ? (
          <span className="text-mute">Sold out</span>
        ) : (
          <>
            From {formatPrice(from)}
            {left <= total * 0.15 && (
              <span className="ml-2 text-alert">Only {plural(left, 'ticket')} left</span>
            )}
          </>
        )}
      </p>
    </li>
  );
}
