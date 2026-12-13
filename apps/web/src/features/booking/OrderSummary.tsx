import type { BookingDetails, EventDetails } from '@tickets/shared';
import { formatDateTime, formatPrice } from '../../lib/format.ts';
import { TIER_COLOR, TIER_NAME, tierOfLabel } from '../../lib/tiers.ts';

export function OrderSummary({ booking, event }: { booking: BookingDetails; event: EventDetails }) {
  return (
    <section
      aria-label="Order summary"
      className="h-fit overflow-hidden rounded-lg border border-rule bg-white"
    >
      <img src={event.imageUrl} alt="" className="h-36 w-full object-cover object-[50%_65%]" />
      <div className="p-5">
        <h2 className="billing text-3xl">{event.artist}</h2>
        <p className="mt-1">{formatDateTime(event.startsAt, event.timeZone)}</p>
        <p className="text-mute">
          {event.venue}, {event.city}
        </p>
        <ul className="mt-4 space-y-3 border-rule border-t pt-4">
          {booking.items.map(({ tier, quantity, unitPriceCents }) => (
            <li key={tier}>
              <p className="flex items-center gap-2 font-semibold">
                <span className={`size-3 rounded-full ${TIER_COLOR[tier].bg}`} />
                {quantity} × {TIER_NAME[tier]}
                <span className="ml-auto tabular-nums">
                  {formatPrice(quantity * unitPriceCents)}
                </span>
              </p>
              <p className="pl-5 text-sm text-mute">
                {booking.tickets.filter((label) => tierOfLabel(label) === tier).join(', ')}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 flex justify-between border-rule border-t pt-4">
          Fees <span className="tabular-nums">$0</span>
        </p>
        <p className="mt-1 flex items-baseline justify-between text-lg font-bold">
          Total <span className="text-2xl tabular-nums">{formatPrice(booking.totalCents)}</span>
        </p>
      </div>
    </section>
  );
}
