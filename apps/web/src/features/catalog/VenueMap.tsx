import type { TicketStatus, TicketSummary, TierCode } from '@tickets/shared';
import { memo } from 'react';
import { formatCount } from '../../lib/format.ts';

const CELL: Record<TicketStatus, string> = {
  available: 'bg-cobalt',
  held: 'bg-white ring-2 ring-inset ring-tomato',
  sold: 'bg-rule',
};
const STATUS_TEXT: Record<TicketStatus, string> = {
  available: 'Available',
  held: 'In someone’s basket',
  sold: 'Sold',
};

/** Laid out as in the hall: stage, barrier, floor, then the balcony at the back. */
const SECTIONS: { tier: TierCode; name: string; cell: string }[] = [
  { tier: 'FRONT_ROW', name: 'Front Row', cell: 'size-4 rounded-sm' },
  { tier: 'GA', name: 'General Admission floor', cell: 'size-2.5 rounded-full' },
  { tier: 'VIP', name: 'VIP balcony', cell: 'size-6 rounded-md' },
];

/** Every ticket in the house. View only: the server picks the best free ones when you book. */
export const VenueMap = memo(function VenueMap({ tickets }: { tickets: TicketSummary[] }) {
  return (
    <div>
      <p className="mx-auto mb-6 w-3/5 rounded-b-[2rem] bg-ink py-2.5 text-center font-semibold text-white">
        Stage
      </p>
      {SECTIONS.map(({ tier, name, cell }) => {
        const section = tickets.filter((ticket) => ticket.tier === tier);
        const free = section.filter((ticket) => ticket.status === 'available').length;
        return (
          <section key={tier} className="mb-6">
            <h3 className="mb-2 text-center text-sm font-semibold">
              {name}: {formatCount(free)} available
            </h3>
            <div aria-hidden="true" className="flex flex-wrap justify-center gap-1">
              {section.map((ticket) => (
                <span
                  key={ticket.label}
                  title={`${ticket.label}: ${STATUS_TEXT[ticket.status]}`}
                  className={`${cell} ${CELL[ticket.status]}`}
                />
              ))}
            </div>
          </section>
        );
      })}
      <ul className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
        {(['available', 'held', 'sold'] as const).map((status) => (
          <li key={status} className="flex items-center gap-2">
            <span className={`size-4 rounded-sm ${CELL[status]}`} />
            {STATUS_TEXT[status]}
          </li>
        ))}
      </ul>
    </div>
  );
});
