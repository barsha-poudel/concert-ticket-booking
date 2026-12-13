import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BookingDetails, EventDetails, PaymentSimulation } from '@tickets/shared';
import { useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { formatCountdown, formatPrice } from '../../lib/format.ts';
import { useUser } from '../../lib/user.tsx';
import { OrderSummary } from './OrderSummary.tsx';
import { useCountdown } from './useCountdown.ts';

/** There is no real payment provider. Each test card stands for one outcome. */
const TEST_CARDS: { value: PaymentSimulation; digits: string; result: string; color: string }[] = [
  { value: 'success', digits: '4242', result: 'Payment is accepted', color: 'bg-ink' },
  { value: 'decline', digits: '0002', result: 'Card is declined', color: 'bg-front' },
  { value: 'timeout', digits: '0119', result: 'Bank does not answer in time', color: 'bg-ga' },
];

interface Props {
  booking: BookingDetails;
  receivedAt: number;
  event: EventDetails;
}

export function CheckoutPage({ booking, receivedAt, event }: Props) {
  const { userId } = useUser();
  const queryClient = useQueryClient();
  const [simulate, setSimulate] = useState<PaymentSimulation>('success');
  const secondsLeft = useCountdown(booking.holdSecondsLeft, receivedAt);
  const ref = { eventId: event.id, bookingId: booking.id };

  const queryKey = ['booking', booking.id, userId];
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const store = (updated: BookingDetails) => {
    queryClient.setQueryData(queryKey, updated);
    for (const key of ['events', 'tickets', 'my-bookings']) {
      queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  // Whatever went wrong, the server knows the real state of the booking. Ask instead of guessing.
  const pay = useMutation({
    mutationFn: () => api.pay(ref, userId, simulate),
    onSuccess: store,
    onError: refresh,
  });
  const cancel = useMutation({
    mutationFn: () => api.cancel(ref, userId),
    onSuccess: store,
    onError: refresh,
  });

  const ranOut = secondsLeft === 0;
  useEffect(() => {
    if (ranOut) queryClient.invalidateQueries({ queryKey: ['booking', booking.id] });
  }, [ranOut, queryClient, booking.id]);

  const checking = booking.payment === 'processing';
  const busy = pay.isPending || cancel.isPending || checking;
  const failed = pay.error ?? cancel.error;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-panel">
      <div className={`sticky top-16 z-20 text-white ${secondsLeft <= 60 ? 'bg-alert' : 'bg-ink'}`}>
        <p className="page flex min-h-12 items-center justify-center gap-2 text-center">
          We are holding your tickets for
          <span
            role="timer"
            aria-label="Time left to pay"
            className="billing min-w-12 text-left text-2xl tabular-nums"
          >
            {formatCountdown(secondsLeft)}
          </span>
        </p>
      </div>

      <div className="page grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:py-10">
        <section>
          <PageTitle>Checkout</PageTitle>
          <fieldset disabled={busy} className="mt-6">
            <legend className="text-lg font-bold">Pay with</legend>
            <p className="mb-3 text-mute">
              This demo takes no real payments. Each test card gives a different result.
            </p>
            <div className="divide-y divide-rule overflow-hidden rounded-lg border border-rule bg-white">
              {TEST_CARDS.map((card) => (
                <label
                  key={card.value}
                  className="flex items-center gap-4 px-4 py-4 has-checked:bg-[#fdf0f5] sm:px-5"
                >
                  <input
                    type="radio"
                    name="card"
                    value={card.value}
                    checked={simulate === card.value}
                    onChange={() => setSimulate(card.value)}
                    className="size-5 shrink-0 accent-brand"
                  />
                  <CardPicture color={card.color} />
                  <span>
                    <span className="block font-semibold">Test card ending {card.digits}</span>
                    <span className="text-sm text-mute">{card.result}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-5 space-y-5">
            {checking && !pay.isPending && (
              <Notice title="Checking your payment">
                The bank is taking longer than usual. Stay on this page and do not pay again.
              </Notice>
            )}
            {booking.payment === 'declined' && !busy && (
              <Notice tone="problem" title="Your card was declined">
                Your tickets are still on hold. Choose another card and try again.
              </Notice>
            )}
            {booking.payment === 'voided' && !busy && (
              <Notice tone="problem" title="That payment did not go through">
                You were not charged. Your tickets are still on hold, so you can try again.
              </Notice>
            )}
            {failed instanceof ApiError && failed.isTemporary && !checking && (
              <Notice tone="problem" title="We could not complete that">
                {failed.message}
              </Notice>
            )}
            <div className="flex flex-wrap gap-3">
              <Button
                className="flex-1 sm:flex-none sm:px-12"
                disabled={busy || ranOut}
                onClick={() => pay.mutate()}
              >
                {pay.isPending || checking ? 'Paying…' : `Pay ${formatPrice(booking.totalCents)}`}
              </Button>
              <Button
                variant="quiet"
                className="min-h-12"
                disabled={busy}
                onClick={() => cancel.mutate()}
              >
                Release tickets
              </Button>
            </div>
          </div>
        </section>
        <OrderSummary booking={booking} event={event} />
      </div>
    </main>
  );
}

function CardPicture({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className={`relative h-8 w-12 shrink-0 rounded-sm ${color}`}>
      <span className="absolute top-2 left-1.5 h-2 w-2.5 rounded-xs bg-[#e9c46a]" />
      <span className="absolute right-1.5 bottom-1.5 left-1.5 h-0.5 bg-white/60" />
    </span>
  );
}
