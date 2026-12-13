import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { useCountries } from '../api/queries.ts';
import { flagOf } from '../lib/country.ts';
import { matchesSearch } from '../lib/search.ts';
import { USERS } from '../lib/session.ts';
import { useUser } from '../lib/user.tsx';

const AVATAR_COLOR: Record<string, string> = {
  'ana-lisbon': 'bg-brand',
  'kenji-tokyo': 'bg-front',
  'priya-mumbai': 'bg-vip',
  'luis-bogota': 'bg-ga',
};

/**
 * Who is buying, and from where. There is no sign-in, so this stands in for an account menu. It
 * uses the browser's own popover, which handles Escape and clicks outside.
 */
export function BuyerMenu() {
  const { userId, setUserId, countryCode, country } = useUser();
  const navigate = useNavigate();
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const user = USERS.find((u) => u.id === userId) ?? USERS[0];

  return (
    <>
      <button
        type="button"
        popoverTarget="buyer-menu"
        aria-expanded={open}
        aria-label={`Booking as ${user.name}, ${country?.name ?? countryCode}. Change`}
        className="flex min-h-11 items-center gap-2.5 rounded-full border border-white/25 py-1 pr-3 pl-1 transition-colors hover:border-white/60 aria-expanded:border-white"
      >
        <Avatar id={user.id} name={user.name} />
        <span className="text-left leading-tight">
          <span className="block text-sm font-bold">{user.name}</span>
          <span className="block max-w-36 truncate text-xs text-white/75">
            {flagOf(countryCode)}
            <span className="ml-1 max-sm:hidden">{country?.name ?? countryCode}</span>
          </span>
        </span>
        <Icon
          path="m5 8 5 5 5-5"
          className={`size-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
        />
      </button>

      <div
        ref={panel}
        id="buyer-menu"
        popover="auto"
        role="dialog"
        aria-label="Who is booking"
        onToggle={(e) => setOpen(e.newState === 'open')}
        className="fixed inset-auto top-[4.25rem] right-[max(1rem,calc((100vw-80rem)/2+2rem))] w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-rule bg-white text-ink shadow-[0_12px_40px_rgb(0_0_0/0.28)] [&_:focus-visible]:outline-brand"
      >
        <fieldset className="px-4 pt-4">
          <legend className="float-left mb-2 font-bold">Booking as</legend>
          <div className="clear-both grid grid-cols-4 gap-2">
            {USERS.map((option) => (
              <label
                key={option.id}
                className="relative flex flex-col items-center gap-1.5 rounded-lg border border-transparent py-2.5 text-sm font-semibold hover:bg-panel has-checked:border-brand has-checked:bg-[#fdf0f5] has-focus-visible:outline-2 has-focus-visible:outline-brand"
              >
                <input
                  type="radio"
                  name="buyer"
                  checked={option.id === userId}
                  onChange={() => {
                    setUserId(option.id);
                    // Someone else's booking page would only show an error.
                    if (location.pathname.includes('/bookings/')) navigate('/');
                  }}
                  className="sr-only"
                />
                <Avatar id={option.id} name={option.name} />
                {option.name}
              </label>
            ))}
          </div>
        </fieldset>

        {/* Built only when needed: it has more than 200 rows. */}
        {open && <CountryPicker />}

        <div className="flex items-center justify-between gap-4 border-rule border-t px-4 py-3">
          <p className="text-sm text-mute">Concert times are also shown in this country's time.</p>
          <button
            type="button"
            onClick={() => panel.current?.hidePopover()}
            className="min-h-10 shrink-0 rounded-md bg-ink px-4 text-sm font-bold text-white"
          >
            Done
          </button>
        </div>
      </div>
    </>
  );
}

function CountryPicker() {
  const { countryCode, setCountryCode } = useUser();
  const countries = useCountries();
  const [query, setQuery] = useState('');
  // The current choice starts at the top, so it can be seen without scrolling.
  const [first] = useState(countryCode);

  const shown = useMemo(() => {
    const all = countries.data ?? [];
    if (query.trim()) return all.filter((c) => matchesSearch(query.trim(), c.name, c.capital));
    return [...all.filter((c) => c.code === first), ...all.filter((c) => c.code !== first)];
  }, [countries.data, query, first]);

  return (
    <fieldset className="pt-4">
      <legend className="sr-only">Country</legend>
      <div className="relative px-4">
        <label htmlFor="country-search" className="mb-2 block font-bold">
          Country
        </label>
        <Icon
          path="M14 14l4 4M15 9A6 6 0 1 1 3 9a6 6 0 0 1 12 0"
          className="pointer-events-none absolute bottom-3 left-7 size-5 text-mute"
        />
        <input
          id="country-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && shown[0]) setCountryCode(shown[0].code);
          }}
          placeholder="Country or capital"
          autoComplete="off"
          className="h-11 w-full rounded-md border border-[#8a8a94] pr-3 pl-10"
        />
      </div>
      <div className="mt-2 h-60 overflow-y-auto overscroll-contain px-2 pb-2">
        {shown.map((country) => (
          <label
            key={country.code}
            className="relative flex min-h-11 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-panel has-checked:bg-[#fdf0f5] has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-brand"
          >
            <input
              type="radio"
              name="country"
              checked={country.code === countryCode}
              onChange={() => setCountryCode(country.code)}
              className="sr-only"
            />
            <span aria-hidden="true" className="w-7 text-center text-2xl leading-none">
              {flagOf(country.code)}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block font-semibold">{country.name}</span>
              {country.capital && (
                <span className="block text-sm text-mute">{country.capital}</span>
              )}
            </span>
            {country.code === countryCode && (
              <Icon path="m4 10 4 4 8-9" className="size-5 text-brand" />
            )}
          </label>
        ))}
        {shown.length === 0 && (
          <p role="status" className="px-2 py-10 text-center text-mute">
            {countries.isPending
              ? 'Loading countries…'
              : countries.isError
                ? 'The country list is unavailable right now.'
                : `No country matches “${query}”`}
          </p>
        )}
      </div>
    </fieldset>
  );
}

function Avatar({ id, name }: { id: string; name: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-9 shrink-0 place-items-center rounded-full font-bold text-white ${AVATAR_COLOR[id]}`}
    >
      {name[0]}
    </span>
  );
}

function Icon({ path, className }: { path: string; className: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={`shrink-0 fill-none stroke-current stroke-2 ${className}`}
    >
      <path d={path} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
