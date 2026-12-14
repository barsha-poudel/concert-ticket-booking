import type { EventDetails } from '@tickets/shared';
import { useState } from 'react';
import { Link } from 'react-router';
import { LocalTime } from '../../components/LocalTime.tsx';
import { dateParts, formatPrice, formatTime, plural } from '../../lib/format.ts';

const SIZE = {
  normal: 'aspect-4/5',
  wide: 'aspect-4/5 sm:col-span-2 sm:aspect-2/1 lg:aspect-auto',
  large: 'aspect-4/5 sm:col-span-2 sm:aspect-2/1 lg:row-span-2 lg:aspect-auto',
};

interface Props {
  event: EventDetails;
  size?: keyof typeof SIZE;
}

/** A gig poster. While one is pointed at, the others step into the dark. */
export function EventCard({ event, size = 'normal' }: Props) {
  const [opened, setOpened] = useState(false);
  const { month, day } = dateParts(event.startsAt, event.timeZone);
  const left = event.tiers.reduce((sum, tier) => sum + tier.available, 0);
  const total = event.tiers.reduce((sum, tier) => sum + tier.total, 0);
  const from = Math.min(...event.tiers.filter((t) => t.available > 0).map((t) => t.priceCents));

  return (
    <li
      className={`${SIZE[size]} reveal group relative isolate flex flex-col justify-between overflow-hidden rounded-2xl transition-opacity duration-300 has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-white motion-reduce:transition-none [@media(hover:hover)]:group-hover/posters:not-hover:opacity-45`}
    >
      <img
        src={event.imageUrl}
        alt=""
        loading="lazy"
        // Grows into the banner of the concert page.
        style={{ viewTransitionName: opened ? 'poster' : undefined }}
        className="absolute inset-0 -z-20 size-full object-cover transition-transform duration-700 ease-out group-hover:scale-108 motion-reduce:transition-none"
      />
      <div className="absolute inset-0 -z-10 bg-linear-to-t from-night/90 via-night/60 via-50% to-transparent to-85%" />
      <p className="m-4 self-start rounded-xl bg-white px-3 py-1.5 text-center text-ink">
        <span className="block text-sm leading-tight font-bold text-brand">{month}</span>
        <span className="billing block text-3xl leading-none">{day}</span>
      </p>
      <div className="p-4">
        <p className="text-sm font-semibold text-white/85">{event.genre}</p>
        <h3
          className={`display mt-1 text-2xl leading-tight ${size === 'large' ? 'sm:text-4xl lg:text-5xl' : ''}`}
        >
          {/* The link covers the whole poster. */}
          <Link
            to={`/events/${event.id}`}
            viewTransition
            onClick={() => setOpened(true)}
            className="outline-none after:absolute after:inset-0"
          >
            {event.artist}
          </Link>
        </h3>
        <p className="mt-2 leading-snug">
          {event.venue}, {event.city}
        </p>
        <p className="text-sm leading-snug text-white/75">
          Starts {formatTime(event.startsAt, event.timeZone)}
          <LocalTime event={event} short />
        </p>
        <p className="mt-3 font-bold">
          {left === 0 ? (
            <span className="text-white/75">Sold out</span>
          ) : (
            <>
              From {formatPrice(from)}
              {left <= total * 0.15 && (
                <span className="ml-2 text-[#ffb4a8]">Only {plural(left, 'ticket')} left</span>
              )}
            </>
          )}
        </p>
      </div>
    </li>
  );
}
