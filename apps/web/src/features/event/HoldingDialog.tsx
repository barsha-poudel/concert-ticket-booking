import type { EventDetails } from '@tickets/shared';
import { ProgressDialog } from '../../components/ProgressDialog.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { TIER_COLOR } from '../../lib/tiers.ts';

interface Props {
  event: EventDetails;
  lines: { tier: EventDetails['tiers'][number]; quantity: number }[];
}

export function HoldingDialog({ event, lines }: Props) {
  return (
    <ProgressDialog label="Reserving your tickets">
      <div className="px-6 py-8 text-center">
        <Spinner className="mx-auto size-12 text-brand" />
        <p role="status" className="billing mt-5 text-3xl">
          Finding your spots
        </p>
        <p className="mt-2 text-mute">
          {event.artist}, {event.venue}
        </p>
        <ul className="mt-5 space-y-2 rounded-lg bg-panel px-4 py-3 text-left font-semibold">
          {lines.map(({ tier, quantity }) => (
            <li key={tier.code} className="flex items-center gap-2">
              <span className={`size-3 rounded-full ${TIER_COLOR[tier.code].bg}`} />
              {quantity} × {tier.name}
            </li>
          ))}
        </ul>
      </div>
    </ProgressDialog>
  );
}
