import type { EventDetails } from '@tickets/shared';
import { useSearchParams } from 'react-router';
import { useEvents } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { SearchField } from '../../components/SiteHeader.tsx';
import { matchesSearch } from '../../lib/search.ts';
import { EventCard } from './EventCard.tsx';
import { Hero } from './Hero.tsx';
import { findHeadliners } from './headliners.ts';

// Starts behind the floating site header, which is see-through.
const HOUSE_LIGHTS_DOWN = 'dark-area -mt-16 min-h-svh bg-night pt-16 text-white';

export function HomePage() {
  const events = useEvents();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const search = (q: string) => setParams(q ? { q } : {}, { replace: true });

  if (!events.data) {
    return (
      <main className={HOUSE_LIGHTS_DOWN}>
        {events.isError ? (
          <div className="page py-16">
            <Notice tone="problem" title="We could not load the concerts">
              <p className="mb-3">{events.error.message}</p>
              <Button variant="quiet" onClick={() => events.refetch()}>
                Try again
              </Button>
            </Notice>
          </div>
        ) : (
          <LoadingHome />
        )}
      </main>
    );
  }

  const shown = events.data.filter((event) => matches(event, query));
  const genres = [...new Set(events.data.map((event) => event.genre))];

  return (
    <main className={HOUSE_LIGHTS_DOWN}>
      {!query && <Hero headliners={findHeadliners(events.data)} />}
      <div className="page py-10 sm:py-16">
        <div className="mb-5 md:hidden">
          <SearchField id="page-search" value={query} onChange={search} />
        </div>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
          <h2 className="display text-3xl sm:text-4xl">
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
                      active
                        ? 'border-white bg-white text-ink'
                        : 'border-white/40 hover:border-white'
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
          <ul className="group/posters mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {shown.map((event, i) => (
              <EventCard
                key={event.id}
                event={event}
                size={query ? 'normal' : sizeOf(i, shown.length)}
              />
            ))}
          </ul>
        ) : (
          <div className="mt-8 rounded-2xl bg-white/8 px-6 py-12 text-center">
            <p className="text-lg font-bold">No concerts match “{query}”</p>
            <p className="mt-1 mb-5 text-white/75">Try an artist, a city or a genre.</p>
            <Button variant="quiet" onClick={() => search('')}>
              Show all concerts
            </Button>
          </div>
        )}
      </div>
      <footer className="border-white/15 border-t">
        <p className="page py-6 text-sm text-white/70">
          Demo project. The bands are real, but these concerts are not, and no tickets are sold
          here.
        </p>
      </footer>
    </main>
  );
}

/** The next concert gets the biggest tile. The last one is wide when that fills the grid. */
function sizeOf(i: number, count: number) {
  if (i === 0) return 'large';
  return i === count - 1 && count % 4 === 0 ? 'wide' : 'normal';
}

function matches(event: EventDetails, query: string): boolean {
  return matchesSearch(query, event.artist, event.tour, event.city, event.venue, event.genre);
}

function LoadingHome() {
  return (
    <div role="status" className="-mt-16 h-svh animate-pulse bg-white/8 motion-reduce:animate-none">
      <span className="sr-only">Loading concerts</span>
    </div>
  );
}
