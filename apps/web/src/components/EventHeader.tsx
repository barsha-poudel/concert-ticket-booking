import type { EventDetails } from '@tickets/shared';
import { formatDateTime } from '../lib/format.ts';
import { USERS } from '../lib/session.ts';

interface Props {
  event: EventDetails;
  userId: string;
  onUserChange: (userId: string) => void;
  /** Smaller on checkout screens, where the poster is no longer the point. */
  compact: boolean;
}

export function EventHeader({ event, userId, onUserChange, compact }: Props) {
  const venueTime = formatDateTime(event.startsAt, event.timeZone);
  const localTime = formatDateTime(event.startsAt);

  return (
    <header className="on-cobalt relative overflow-hidden bg-cobalt text-white">
      {/* On narrow screens the comet gets its own space above the title. */}
      <Comet
        className={`pointer-events-none absolute top-0 right-0 w-full lg:h-full ${
          compact ? 'hidden lg:block' : 'h-44'
        }`}
      />
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex justify-end pt-4">
          <label className="flex items-center gap-2 rounded-lg bg-cobalt-deep py-1 pr-1 pl-3 text-sm">
            Booking as
            <select
              value={userId}
              onChange={(e) => onUserChange(e.target.value)}
              className="min-h-9 rounded-md bg-white px-2 font-semibold text-ink"
            >
              {USERS.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name} in {user.city}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className={compact ? 'pt-2 pb-6' : 'pt-32 pb-12 lg:pt-16 lg:pb-16'}>
          <h1 className={`poster ${compact ? 'text-3xl' : 'text-6xl sm:text-8xl'}`}>
            {event.artist.split(' ').map((word) => (
              <span key={word} className={compact ? '' : 'block'}>
                {word}{' '}
              </span>
            ))}
          </h1>
          <p className={`font-semibold ${compact ? 'mt-1' : 'mt-5 text-xl sm:text-2xl'}`}>
            {event.tour} at {event.venue}, {event.city}
          </p>
          <p className={compact ? '' : 'mt-2 text-lg'}>
            {venueTime} in {event.city}
          </p>
          {localTime !== venueTime && <p className="text-white/85">{localTime} your time</p>}
        </div>
      </div>
    </header>
  );
}

/** A folded-paper comet crossing its orbit. */
function Comet({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 1200 520"
      preserveAspectRatio="xMaxYMid slice"
      className={className}
      aria-hidden="true"
    >
      <g fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="2">
        <ellipse cx="930" cy="290" rx="470" ry="170" transform="rotate(-24 930 290)" />
        <ellipse cx="930" cy="290" rx="330" ry="104" transform="rotate(-24 930 290)" />
      </g>
      <path d="M815 372 1250 20 1250 130z" fill="#fff" />
      <path d="M815 372 1250 130 1250 232z" fill="#c3cbff" />
      <path d="M815 372 1250 232 1180 318z" fill="#8e9bff" />
      <circle cx="812" cy="376" r="58" fill="#ff5136" />
      <path d="M812 318a58 58 0 0 1 0 116c24-30 24-86 0-116z" fill="#d93a21" />
    </svg>
  );
}
