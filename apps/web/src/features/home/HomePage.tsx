import type { EventDetails } from '@tickets/shared';
import { Link, useSearchParams } from 'react-router';
import { useEvents } from '../../api/queries.ts';
import { Button, buttonStyle } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { SearchField } from '../../components/SiteHeader.tsx';
import { formatDate, formatTime } from '../../lib/format.ts';
import { EventCard } from './EventCard.tsx';

const FEATURED_ID = 'nepathya-lisbon-2027';

export function HomePage() {
  const events = useEvents();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const search = (q: string) => setParams(q ? { q } : {}, { replace: true });

  if (!events.data) {
    return (
      <main className="page py-16">
        {events.isError ? (
          <Notice tone="problem" title="We could not load the concerts">
            <p className="mb-3">{events.error.message}</p>
            <Button variant="quiet" onClick={() => events.refetch()}>
              Try again
            </Button>
          </Notice>
        ) : (
          <LoadingCards />
        )}
      </main>
    );
  }

  const featured = events.data.find((event) => event.id === FEATURED_ID) ?? events.data[0];
  const shown = events.data.filter((event) => matches(event, query));
  const genres = [...new Set(events.data.map((event) => event.genre))];

  return (
    <main>
      {featured && !query && <Featured event={featured} />}
      <div className="page py-8 sm:py-10">
        <div className="mb-5 md:hidden">
          <SearchField id="page-search" value={query} onChange={search} />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <h2 className="billing text-3xl sm:text-4xl">
            {query ? `Results for “${query}”` : 'Upcoming concerts'}
          </h2>
          <ul className="-mx-4 flex max-w-[100vw] gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {genres.map((genre) => {
              const active = genre.toLowerCase() === query.toLowerCase();
              return (
                <li key={genre}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => search(active ? '' : genre)}
                    className={`min-h-10 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors ${
                      active ? 'border-ink bg-ink text-white' : 'border-rule hover:border-ink'
                    }`}
                  >
                    {genre}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {shown.length > 0 ? (
          <ul className="mt-6 grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {shown.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </ul>
        ) : (
          <div className="mt-8 rounded-lg bg-panel px-6 py-12 text-center">
            <p className="text-lg font-bold">No concerts match “{query}”</p>
            <p className="mt-1 mb-5 text-mute">Try an artist, a city or a genre.</p>
            <Button variant="quiet" onClick={() => search('')}>
              Show all concerts
            </Button>
          </div>
        )}
      </div>
      <footer className="border-rule border-t">
        <p className="page py-6 text-sm text-mute">
          Demo project. The bands are real, but these concerts are not, and no tickets are sold
          here.
        </p>
      </footer>
    </main>
  );
}

function matches(event: EventDetails, query: string): boolean {
  // Ignores accents, so "sao paulo" finds São Paulo.
  const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const text = plain([event.artist, event.tour, event.city, event.venue, event.genre].join(' '));
  return plain(query)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

function Featured({ event }: { event: EventDetails }) {
  return (
    <section className="dark-area relative bg-night text-white">
      <img
        src={event.imageUrl}
        alt=""
        className="absolute inset-0 size-full object-cover object-[50%_70%]"
      />
      <div className="absolute inset-0 bg-linear-to-t from-night via-night/55 to-night/10 sm:bg-linear-to-r sm:from-night/95 sm:via-night/50 sm:to-transparent" />
      <div className="page relative flex min-h-104 flex-col justify-end py-10 sm:min-h-112 sm:justify-center">
        <h1 className="billing text-6xl sm:text-8xl">{event.artist}</h1>
        <p className="mt-3 text-xl font-semibold sm:text-2xl">{event.tour}</p>
        <p className="mt-2 text-lg text-white/90">
          {formatDate(event.startsAt, event.timeZone)}, {formatTime(event.startsAt, event.timeZone)}
          <br />
          {event.venue}, {event.city}
        </p>
        <p className="mt-6">
          <Link to={`/events/${event.id}`} className={`${buttonStyle.primary} w-full sm:w-auto`}>
            Find tickets
          </Link>
        </p>
      </div>
    </section>
  );
}

function LoadingCards() {
  return (
    <div role="status">
      <span className="sr-only">Loading concerts</span>
      <div className="grid animate-pulse gap-5 motion-reduce:animate-none sm:grid-cols-2 lg:grid-cols-4">
        {['a', 'b', 'c', 'd'].map((key) => (
          <div key={key} className="aspect-4/5 rounded-lg bg-panel" />
        ))}
      </div>
    </div>
  );
}
