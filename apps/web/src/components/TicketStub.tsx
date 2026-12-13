import type { EventDetails } from '@tickets/shared';

interface Props {
  label: string;
  event: EventDetails;
  sold?: boolean;
}

export function TicketStub({ label, event, sold = false }: Props) {
  const tier = event.tiers.find((t) => label.startsWith(t.code === 'FRONT_ROW' ? 'FR' : t.code));
  return (
    <li
      className={`flex overflow-hidden rounded-lg border-2 ${
        sold ? 'border-cobalt bg-cobalt text-white' : 'border-cobalt border-dashed bg-white'
      }`}
    >
      <div className="flex-1 px-4 py-3">
        <p className="font-semibold">{tier?.name}</p>
        <p className={`text-sm ${sold ? 'text-white/85' : 'text-mute'}`}>
          {event.artist}, {event.venue}
        </p>
      </div>
      <p
        className={`poster grid place-items-center border-l-2 border-dashed px-4 text-xl tabular-nums ${
          sold ? 'border-white/60' : 'border-cobalt text-cobalt'
        }`}
      >
        {label}
      </p>
    </li>
  );
}
