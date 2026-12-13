import { Link, NavLink, useNavigate, useSearchParams } from 'react-router';
import { USERS } from '../lib/session.ts';
import { useUser } from '../lib/user.tsx';

export function SiteHeader() {
  const { userId, setUserId } = useUser();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  return (
    <header className="dark-area sticky top-0 z-30 bg-night text-white">
      <div className="page flex h-16 items-center gap-3 sm:gap-6">
        <Link to="/" className="billing flex items-center gap-2 text-2xl">
          <img src="/icon.svg" alt="" className="size-8" />
          Encore
        </Link>
        <search className="ml-auto hidden max-w-md flex-1 md:ml-0 md:block">
          <SearchField
            id="header-search"
            value={params.get('q') ?? ''}
            onChange={(q) => navigate(q ? `/?q=${encodeURIComponent(q)}` : '/', { replace: true })}
          />
        </search>
        <nav className="ml-auto flex items-center gap-2 sm:gap-4">
          <NavLink
            to="/tickets"
            className="flex min-h-11 items-center px-2 font-semibold underline-offset-4 hover:underline aria-[current=page]:underline"
          >
            My tickets
          </NavLink>
          <label className="flex items-center gap-2 text-sm">
            <span className="sr-only lg:not-sr-only lg:text-white/75">Booking as</span>
            <select
              value={userId}
              onChange={(e) => {
                setUserId(e.target.value);
                // Someone else's booking page would only show an error.
                if (location.pathname.includes('/bookings/')) navigate('/');
              }}
              className="min-h-10 max-w-32 rounded-md border border-white/25 bg-night px-2 font-semibold text-white sm:max-w-none"
            >
              {USERS.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} in {user.city}
                </option>
              ))}
            </select>
          </label>
        </nav>
      </div>
    </header>
  );
}

interface SearchFieldProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
}

export function SearchField({ id, value, onChange }: SearchFieldProps) {
  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        Search by artist, city, venue or genre
      </label>
      <svg
        viewBox="0 0 20 20"
        className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 fill-none stroke-mute stroke-2"
        aria-hidden="true"
      >
        <circle cx="9" cy="9" r="6" />
        <path d="m14 14 4 4" strokeLinecap="round" />
      </svg>
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Artist, city, venue or genre"
        className="h-11 w-full rounded-md border border-[#8a8a94] bg-white pr-3 pl-11 text-base text-ink placeholder:text-mute"
      />
    </div>
  );
}
