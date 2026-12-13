import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BookingDetails, EventDetails, PaymentSimulation } from '@tickets/shared';
import { useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { TicketStub } from '../../components/TicketStub.tsx';
import { formatCountdown, formatPrice, plural } from '../../lib/format.ts';
import { useCountdown } from './useCountdown.ts';

const PAYMENT_OPTIONS: { value: PaymentSimulation; label: string; hint: string }[] = [
  { value: 'success', label: 'Payment works', hint: 'The card is accepted' },
  { value: 'decline', label: 'Card is declined', hint: 'You keep the hold and can try again' },
  { value: 'timeout', label: 'Bank does not answer', hint: 'We find out what happened for you' },
];

interface Props {
  booking: BookingDetails;
  receivedAt: number;
  event: EventDetails;
  userId: string;
}

export function CheckoutPage({ booking, receivedAt, event, userId }: Props) {
  const queryClient = useQueryClient();
  const [simulate, setSimulate] = useState<PaymentSimulation>('success');
  const secondsLeft = useCountdown(booking.holdSecondsLeft, receivedAt);
  const ref = { eventId: event.id, bookingId: booking.id };

  const queryKey = ['booking', booking.id, userId];
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const store = (updated: BookingDetails) => queryClient.setQueryData(queryKey, updated);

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
    <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section>
        <PageTitle>Your tickets are on hold</PageTitle>
        <p className="mt-2 text-lg">Pay before the time runs out to make them yours.</p>
        <p
          role="timer"
          aria-label="Time left to pay"
          className={`poster mt-6 text-7xl tabular-nums ${secondsLeft <= 60 ? 'text-alert' : 'text-cobalt'}`}
        >
          {formatCountdown(secondsLeft)}
        </p>
        <h3 className="mt-8 mb-3 text-lg font-bold">{plural(booking.tickets.length, 'ticket')}</h3>
        <ul className="grid gap-3 sm:grid-cols-2">
          {booking.tickets.map((label) => (
            <TicketStub key={label} label={label} event={event} />
          ))}
        </ul>
      </section>

      <section className="h-fit rounded-xl bg-tint p-6">
        <h3 className="text-xl font-extrabold">Payment</h3>
        <p className="mt-1 text-sm text-mute">
          This is a demo without real payments, so you choose the outcome.
        </p>
        <fieldset disabled={busy} className="mt-4 space-y-2">
          <legend className="sr-only">Payment outcome</legend>
          {PAYMENT_OPTIONS.map((option) => (
            <label
              key={option.value}
              className="flex gap-3 rounded-lg border-2 border-transparent bg-white px-4 py-3 has-checked:border-cobalt"
            >
              <input
                type="radio"
                name="simulate"
                value={option.value}
                checked={simulate === option.value}
                onChange={() => setSimulate(option.value)}
                className="size-5 shrink-0 accent-cobalt"
              />
              <span>
                <span className="block font-semibold">{option.label}</span>
                <span className="text-sm text-mute">{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <div className="mt-4 space-y-4">
          {checking && !pay.isPending && (
            <Notice title="Checking your payment">
              The bank is taking longer than usual. Stay on this page and do not pay again.
            </Notice>
          )}
          {booking.payment === 'declined' && !busy && (
            <Notice tone="problem" title="Your card was declined">
              Your tickets are still on hold. Choose another outcome and try again.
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
          <Button className="w-full" disabled={busy || ranOut} onClick={() => pay.mutate()}>
            {pay.isPending || checking ? 'Paying…' : `Pay ${formatPrice(booking.totalCents)}`}
          </Button>
          <Button
            variant="quiet"
            className="w-full"
            disabled={busy}
            onClick={() => cancel.mutate()}
          >
            Release tickets
          </Button>
        </div>
      </section>
    </div>
  );
}
