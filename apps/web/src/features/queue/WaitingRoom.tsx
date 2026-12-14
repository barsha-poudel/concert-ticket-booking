import type { EventDetails } from '@tickets/shared';
import { useRef } from 'react';
import { PageTitle } from '../../components/PageTitle.tsx';
import { formatCount, formatWait } from '../../lib/format.ts';
import type { QueuePosition } from './reserveTickets.ts';

interface Props {
  event: EventDetails;
  position: QueuePosition;
  onLeave: () => void;
}

export function WaitingRoom({ event, position, onLeave }: Props) {
  const start = useRef(position.ahead);
  start.current = Math.max(start.current, position.ahead);
  const progress = start.current === 0 ? 100 : (1 - position.ahead / start.current) * 100;

  return (
    <main className="dark-area relative grid min-h-[calc(100vh-4rem)] place-items-center overflow-hidden bg-night text-white">
      <img src={event.imageUrl} alt="" className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-0 bg-night/80" />
      <section className="relative w-full max-w-xl px-4 py-12 text-center">
        <p className="mb-2 text-lg font-semibold">
          {event.artist}, {event.city}
        </p>
        <PageTitle>You are in line</PageTitle>
        <p className="billing mt-8 text-8xl tabular-nums sm:text-9xl">
          {formatCount(position.ahead)}
        </p>
        <p className="mt-1 text-lg" role="status">
          {position.ahead === 1 ? 'person' : 'people'} ahead of you,{' '}
          {formatWait(position.waitSeconds)} to go
        </p>
        <div className="mt-8 h-3 overflow-hidden rounded-full bg-white/20">
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-1000 motion-reduce:transition-none"
            style={{ width: `${Math.max(progress, 3)}%` }}
          />
        </div>
        <p className="mt-8">
          Your number is {formatCount(position.number)}. Keep this page open, and we will reserve
          your tickets the moment it is your turn.
        </p>
        <button
          type="button"
          onClick={onLeave}
          className="mt-6 min-h-11 rounded-full border border-white/40 px-5 font-semibold hover:border-white"
        >
          Leave the line
        </button>
      </section>
    </main>
  );
}
