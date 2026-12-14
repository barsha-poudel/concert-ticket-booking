import type { EventDetails } from '@tickets/shared';
import { Link } from 'react-router';
import { LocalTime } from '../../components/LocalTime.tsx';
import { formatDateTime } from '../../lib/format.ts';

export function EventBanner({ event }: { event: EventDetails }) {
  const venueTime = formatDateTime(event.startsAt, event.timeZone);
  return (
    <section className="dark-area relative overflow-hidden bg-night text-white">
      <img
        src={event.imageUrl}
        alt=""
        style={{ viewTransitionName: 'poster' }}
        className="absolute inset-0 size-full object-cover object-[50%_65%]"
      />
      {/* Named, so that both stay above the picture while it moves here from the home page. */}
      <div
        className="absolute inset-0 bg-linear-to-r from-night/95 via-night/75 to-night/20"
        style={{ viewTransitionName: 'banner-shade' }}
      />
      <div className="page relative py-5 sm:py-7" style={{ viewTransitionName: 'banner-text' }}>
        <nav aria-label="Breadcrumb" className="text-sm text-white/80">
          <Link to="/" viewTransition className="underline-offset-4 hover:underline">
            All concerts
          </Link>
          <span aria-hidden="true"> / </span>
          {event.genre}
        </nav>
        <h1 className="billing mt-2 text-5xl sm:text-6xl">{event.artist}</h1>
        <p className="mt-1.5 text-lg font-semibold">{event.tour}</p>
        <p className="mt-2">
          {venueTime} in {event.city}, {event.venue}
        </p>
        <p className="text-white/80">
          <LocalTime event={event} />
        </p>
      </div>
    </section>
  );
}
