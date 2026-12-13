import { useRef } from 'react';
import { Button } from '../../components/Button.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { formatCount, formatWait } from '../../lib/format.ts';
import type { QueuePosition } from './reserveTickets.ts';

interface Props {
  position: QueuePosition;
  onLeave: () => void;
}

export function WaitingRoom({ position, onLeave }: Props) {
  const start = useRef(position.ahead);
  start.current = Math.max(start.current, position.ahead);
  const progress = start.current === 0 ? 100 : (1 - position.ahead / start.current) * 100;

  return (
    <section className="mx-auto max-w-2xl py-10">
      <PageTitle>You are in line</PageTitle>
      <p className="mt-3 text-lg">
        Keep this page open. We will reserve your tickets as soon as it is your turn.
      </p>
      <p className="poster mt-10 text-7xl text-cobalt tabular-nums sm:text-8xl">
        {formatCount(position.ahead)}
      </p>
      <p className="mt-2 text-lg" role="status">
        {position.ahead === 1 ? 'person' : 'people'} ahead of you,{' '}
        {formatWait(position.waitSeconds)}. Your number is {formatCount(position.number)}.
      </p>
      <div className="mt-8 h-3 overflow-hidden rounded-full bg-tint">
        <div
          className="h-full rounded-full bg-tomato transition-[width] duration-1000 motion-reduce:transition-none"
          style={{ width: `${Math.max(progress, 3)}%` }}
        />
      </div>
      <p className="mt-8 text-mute">Refreshing will not move you back.</p>
      <Button variant="quiet" className="mt-4" onClick={onLeave}>
        Leave the line
      </Button>
    </section>
  );
}
