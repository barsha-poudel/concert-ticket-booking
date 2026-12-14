import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type EventDetails,
  MAX_TICKETS_PER_BOOKING,
  type ShortageDetails,
  type TierCode,
} from '@tickets/shared';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../../api/client.ts';
import { useTickets } from '../../api/queries.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { formatPrice, plural } from '../../lib/format.ts';
import { useUser } from '../../lib/user.tsx';
import { type QueuePosition, reserveTickets } from '../queue/reserveTickets.ts';
import { WaitingRoom } from '../queue/WaitingRoom.tsx';
import { EventBanner } from './EventBanner.tsx';
import { HoldingDialog } from './HoldingDialog.tsx';
import { TierRow } from './TierRow.tsx';
import { VenueMap } from './VenueMap.tsx';

/**
 * Holding tickets takes a few milliseconds. Jumping straight to checkout looks as if nothing was
 * checked, so this step stays readable for a moment. It delays the page, not the hold.
 */
const MIN_HOLDING_MS = 1400;

export function EventPage({ event }: { event: EventDetails }) {
  const { userId } = useUser();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tickets = useTickets(event.id);
  const [wanted, setWanted] = useState<Partial<Record<TierCode, number>>>({});
  const [position, setPosition] = useState<QueuePosition | null>(null);
  const attempt = useRef<AbortController>(null);

  // Others are buying too, so never show more than what is left.
  const lines = event.tiers.map((tier) => ({
    tier,
    quantity: Math.min(wanted[tier.code] ?? 0, tier.available),
  }));
  const chosen = lines.filter((line) => line.quantity > 0);
  const count = chosen.reduce((sum, line) => sum + line.quantity, 0);
  const totalCents = chosen.reduce((sum, line) => sum + line.quantity * line.tier.priceCents, 0);
  const selected = Object.fromEntries(chosen.map((line) => [line.tier.code, line.quantity]));

  const reserve = useMutation({
    mutationFn: async (lines: typeof chosen) => {
      const controller = new AbortController();
      const { signal } = controller;
      attempt.current = controller;
      const readable = new Promise((resolve) => setTimeout(resolve, MIN_HOLDING_MS));
      try {
        return await reserveTickets({
          eventId: event.id,
          userId,
          items: lines.map((line) => ({ tier: line.tier.code, quantity: line.quantity })),
          signal,
          onQueue: setPosition,
        });
      } finally {
        await readable;
        signal.throwIfAborted(); // The buyer left meanwhile. The hold is under "My tickets".
      }
    },
    onSuccess: (booking) => navigate(`/events/${event.id}/bookings/${booking.id}`),
    onSettled: () => {
      setPosition(null);
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['tickets'] });
    },
  });

  // Switching user or leaving the page gives up the place in line.
  useEffect(() => () => attempt.current?.abort(), []);

  if (position) {
    return (
      <WaitingRoom event={event} position={position} onLeave={() => attempt.current?.abort()} />
    );
  }

  const canAdd = (tier: TierCode) => {
    const line = lines.find((l) => l.tier.code === tier);
    if (!line || reserve.isPending) return false;
    return line.quantity < line.tier.available && count < MAX_TICKETS_PER_BOOKING;
  };
  const change = (tier: TierCode, quantity: number) => {
    reserve.reset();
    setWanted({ ...selected, [tier]: quantity });
  };
  const reserveButton = (
    <Button
      className="w-full"
      disabled={count === 0 || reserve.isPending}
      onClick={() => reserve.mutate(chosen)}
    >
      Reserve tickets
    </Button>
  );

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-panel">
      {reserve.isPending && <HoldingDialog event={event} lines={reserve.variables} />}
      <EventBanner event={event} />
      <div className="pb-24 lg:pb-8">
        <div className="page grid lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-8">
          <section aria-label="Venue map" className="py-6 lg:py-8">
            {tickets.data ? (
              <VenueMap
                tickets={tickets.data}
                tiers={event.tiers}
                selected={selected}
                canAdd={canAdd}
                onAdd={(tier) => change(tier, (selected[tier] ?? 0) + 1)}
              />
            ) : (
              <p className="grid min-h-80 place-items-center text-mute">
                {tickets.isError
                  ? 'The map is unavailable. You can still choose tickets from the list.'
                  : 'Loading the venue map…'}
              </p>
            )}
          </section>

          <section
            aria-label="Tickets"
            className="-mx-4 bg-white sm:mx-0 lg:self-start lg:overflow-clip lg:rounded-2xl lg:shadow-[0_0_0_1px_var(--color-rule)]"
          >
            <div className="border-rule border-b px-5 py-4">
              <h2 className="billing text-3xl">Tickets</h2>
              <p className="text-sm text-mute">
                Up to {MAX_TICKETS_PER_BOOKING} per booking. We give you the best free spots.
              </p>
            </div>
            <ul>
              {lines.map(({ tier, quantity }) => (
                <TierRow
                  key={tier.code}
                  tier={tier}
                  quantity={quantity}
                  canAdd={canAdd(tier.code)}
                  onChange={(next) => change(tier.code, next)}
                />
              ))}
            </ul>
            <ReserveProblem error={reserve.error} event={event} />
            <div className="sticky bottom-0 hidden bg-white px-5 py-4 shadow-[0_-1px_0_var(--color-rule)] lg:block">
              <p className="flex items-baseline justify-between">
                <span>{plural(count, 'ticket')}, no extra fees</span>
                <span className="text-2xl font-bold tabular-nums">{formatPrice(totalCents)}</span>
              </p>
              <div className="mt-3">{reserveButton}</div>
              <p className="mt-3 text-center text-sm text-mute">
                Prices in US dollars. You have 5 minutes to pay.
              </p>
            </div>
          </section>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-4 border-rule border-t bg-white px-4 py-3 lg:hidden">
        <p className="shrink-0 leading-tight">
          <span className="block text-sm text-mute">{plural(count, 'ticket')}</span>
          <span className="text-lg font-bold tabular-nums">{formatPrice(totalCents)}</span>
        </p>
        {reserveButton}
      </div>
    </main>
  );
}

function ReserveProblem({ error, event }: { error: Error | null; event: EventDetails }) {
  if (!error || error.name === 'AbortError') return null;

  if (error instanceof ApiError && error.code === 'NOT_ENOUGH_TICKETS') {
    const { shortages } = error.details as ShortageDetails;
    return (
      <div className="p-5 pb-0">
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
    <div className="p-5 pb-0">
      <Notice tone="problem" title="Your tickets were not reserved">
        {error.message}
      </Notice>
    </div>
  );
}
