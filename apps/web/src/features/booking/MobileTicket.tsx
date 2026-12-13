import type { BookingDetails, EventDetails } from '@tickets/shared';
import { encode } from 'uqr';
import { formatDate, formatTime } from '../../lib/format.ts';
import { TIER_COLOR, TIER_NAME, tierOfLabel } from '../../lib/tiers.ts';

interface Props {
  label: string;
  booking: BookingDetails;
  event: EventDetails;
}

export function MobileTicket({ label, booking, event }: Props) {
  const tier = tierOfLabel(label);
  return (
    <li className="overflow-hidden rounded-xl bg-white shadow-[0_1px_2px_rgb(0_0_0/0.08),0_8px_24px_rgb(0_0_0/0.08)]">
      <div className="relative h-32 bg-night">
        <img src={event.imageUrl} alt="" className="size-full object-cover object-[50%_65%]" />
        <div className="absolute inset-0 bg-linear-to-t from-night/90 to-night/10" />
        <h2 className="billing absolute bottom-3 left-5 text-3xl text-white">{event.artist}</h2>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 py-4">
        <Fact name="Date">{formatDate(event.startsAt, event.timeZone)}</Fact>
        <Fact name="Starts">
          {formatTime(event.startsAt, event.timeZone)} in {event.city}
        </Fact>
        <Fact name="Venue">{event.venue}</Fact>
        <Fact name="Section">
          <span className={`mr-1.5 inline-block size-3 rounded-full ${TIER_COLOR[tier].bg}`} />
          {TIER_NAME[tier]}
        </Fact>
      </dl>
      {/* The tear line, with the two punched notches. */}
      <div className="relative border-rule border-t-2 border-dashed before:absolute before:-top-3 before:-left-3 before:size-6 before:rounded-full before:bg-panel after:absolute after:-top-3 after:-right-3 after:size-6 after:rounded-full after:bg-panel" />
      <div className="flex items-center justify-between gap-4 px-5 py-5">
        <div>
          <p className="text-sm text-mute">Ticket</p>
          <p className="billing text-4xl tabular-nums">{label}</p>
          <p className="mt-2 text-sm text-mute">Show this code at the door</p>
        </div>
        <QrCode value={`encore:${booking.id}:${label}`} />
      </div>
    </li>
  );
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-mute">{name}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

function QrCode({ value }: { value: string }) {
  const { data, size } = encode(value);
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('');
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="size-28 shrink-0"
      shapeRendering="crispEdges"
      role="img"
      aria-label="Entry code"
    >
      <path d={path} />
    </svg>
  );
}
