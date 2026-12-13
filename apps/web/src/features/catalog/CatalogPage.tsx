import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type BookingDetails,
  type EventDetails,
  MAX_TICKETS_PER_BOOKING,
  type ShortageDetails,
  type TierCode,
} from '@tickets/shared';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { formatPrice, plural } from '../../lib/format.ts';
import { type QueuePosition, reserveTickets } from '../queue/reserveTickets.ts';
import { WaitingRoom } from '../queue/WaitingRoom.tsx';
import { TierPicker } from './TierPicker.tsx';
import { VenueMap } from './VenueMap.tsx';

interface Props {
  event: EventDetails;
  userId: string;
  onReserved: (booking: BookingDetails) => void;
}

export function CatalogPage({ event, userId, onReserved }: Props) {
  const queryClient = useQueryClient();
  const [wanted, setWanted] = useState<Partial<Record<TierCode, number>>>({});
  const [position, setPosition] = useState<QueuePosition | null>(null);
  const attempt = useRef<AbortController>(null);

  const tickets = useQuery({
    queryKey: ['tickets', event.id],
    queryFn: () => api.tickets(event.id),
    refetchInterval: 5000,
  });

  // Others are buying too, so never show more than what is left.
  const lines = event.tiers.map((tier) => ({
    tier,
    quantity: Math.min(wanted[tier.code] ?? 0, tier.available),
  }));
  const chosen = lines.filter((line) => line.quantity > 0);
  const count = chosen.reduce((sum, line) => sum + line.quantity, 0);
  const totalCents = chosen.reduce((sum, line) => sum + line.quantity * line.tier.priceCents, 0);

  const reserve = useMutation({
    mutationFn: () => {
      attempt.current = new AbortController();
      return reserveTickets({
        eventId: event.id,
        userId,
        items: chosen.map((line) => ({ tier: line.tier.code, quantity: line.quantity })),
        signal: attempt.current.signal,
        onQueue: setPosition,
      });
    },
    onSuccess: onReserved,
    onSettled: () => {
      setPosition(null);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });

  // Switching user or leaving the page gives up the place in line.
  useEffect(() => () => attempt.current?.abort(), []);

  if (position) {
    return <WaitingRoom position={position} onLeave={() => attempt.current?.abort()} />;
  }

  const reserveButton = (
    <Button
      className="w-full"
      disabled={count === 0 || reserve.isPending}
      onClick={() => reserve.mutate()}
    >
      {reserve.isPending ? 'Reserving…' : 'Reserve tickets'}
    </Button>
  );

  return (
    <div className="grid gap-x-14 gap-y-10 pb-28 lg:grid-cols-[minmax(0,1fr)_20rem] lg:pb-0">
      <div>
        <h2 className="text-3xl font-extrabold">Choose your tickets</h2>
        <p className="mt-1 mb-5 text-mute">
          Up to {MAX_TICKETS_PER_BOOKING} per booking. All prices in US dollars.
        </p>
        <ul className="border-rule border-b">
          {lines.map(({ tier, quantity }) => (
            <TierPicker
              key={tier.code}
              tier={tier}
              quantity={quantity}
              roomLeft={MAX_TICKETS_PER_BOOKING - count}
              onChange={(next) => {
                reserve.reset();
                setWanted({ ...wanted, [tier.code]: next });
              }}
            />
          ))}
        </ul>
        <ReserveProblem error={reserve.error} event={event} />

        <h2 className="mt-12 mb-6 text-2xl font-extrabold">Every ticket in the hall</h2>
        {tickets.data ? (
          <VenueMap tickets={tickets.data} />
        ) : (
          <p className="text-mute">
            {tickets.isError ? 'The map is unavailable.' : 'Loading map…'}
          </p>
        )}
      </div>

      <aside className="hidden lg:block">
        <div className="sticky top-6 rounded-xl bg-tint p-6">
          <h2 className="text-xl font-extrabold">Your order</h2>
          {count === 0 ? (
            <p className="mt-2 text-mute">Add tickets to get started.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {chosen.map(({ tier, quantity }) => (
                <li key={tier.code} className="flex justify-between gap-4">
                  <span>
                    {quantity} × {tier.name}
                  </span>
                  <span className="tabular-nums">{formatPrice(quantity * tier.priceCents)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="my-4 flex justify-between border-ink/15 border-t pt-4 text-lg font-bold">
            Total <span className="tabular-nums">{formatPrice(totalCents)}</span>
          </p>
          {reserveButton}
          <p className="mt-3 text-sm text-mute">
            We hold your tickets for 5 minutes while you pay. Nothing is charged yet.
          </p>
        </div>
      </aside>

      <div className="fixed inset-x-0 bottom-0 flex items-center gap-4 border-rule border-t bg-white px-4 py-3 lg:hidden">
        <p className="shrink-0 leading-tight">
          <span className="block text-sm text-mute">{plural(count, 'ticket')}</span>
          <span className="text-lg font-bold tabular-nums">{formatPrice(totalCents)}</span>
        </p>
        {reserveButton}
      </div>
    </div>
  );
}

function ReserveProblem({ error, event }: { error: Error | null; event: EventDetails }) {
  if (!error || error.name === 'AbortError') return null;

  if (error instanceof ApiError && error.code === 'NOT_ENOUGH_TICKETS') {
    const { shortages } = error.details as ShortageDetails;
    return (
      <div className="mt-5">
        <Notice tone="problem" title="Someone was faster. Nothing was reserved.">
          <ul>
            {shortages.map(({ tier, requested, available }) => (
              <li key={tier}>
                You asked for {requested} {event.tiers.find((t) => t.code === tier)?.name}, and{' '}
                {available === 0
                  ? 'none are'
                  : `only ${available} ${available === 1 ? 'is' : 'are'}`}{' '}
                left.
              </li>
            ))}
          </ul>
          <p>Tickets can come back when someone does not pay in time.</p>
        </Notice>
      </div>
    );
  }
  return (
    <div className="mt-5">
      <Notice tone="problem" title="Your tickets were not reserved">
        {error.message}
      </Notice>
    </div>
  );
}
