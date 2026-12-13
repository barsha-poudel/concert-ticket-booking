import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { BookingDetails, EventDetails } from '@tickets/shared';
import { useEffect, useState } from 'react';
import { ApiError, api } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { Spinner } from '../../components/Spinner.tsx';
import { formatCountdown, formatPrice } from '../../lib/format.ts';
import { useUser } from '../../lib/user.tsx';
import { CardForm } from './CardForm.tsx';
import { OrderSummary } from './OrderSummary.tsx';
import { PaymentDialog } from './PaymentDialog.tsx';
import { TEST_CARDS } from './testCards.ts';
import { useCountdown } from './useCountdown.ts';

interface Props {
  booking: BookingDetails;
  receivedAt: number;
  event: EventDetails;
  /** Called when the buyer has seen that the payment worked. */
  onFinished: () => void;
}

export function CheckoutPage({ booking, receivedAt, event, onFinished }: Props) {
  const { userId } = useUser();
  const queryClient = useQueryClient();
  const [card, setCard] = useState(TEST_CARDS[0]);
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
    mutationFn: () => api.pay(ref, userId, card.value),
    onSuccess: store,
    onError: refresh,
  });
  const cancel = useMutation({
    mutationFn: () => api.cancel(ref, userId),
    onSuccess: store,
    onError: refresh,
  });

  const approved = booking.status === 'confirmed';
  const ranOut = secondsLeft === 0 && !approved;
  useEffect(() => {
    if (ranOut) queryClient.invalidateQueries({ queryKey: ['booking', booking.id] });
  }, [ranOut, queryClient, booking.id]);

  const checking = booking.payment === 'processing';
  const busy = pay.isPending || cancel.isPending || checking;
  const failed = pay.error ?? cancel.error;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-panel">
      {(pay.isPending || checking || approved) && (
        <PaymentDialog
          totalCents={booking.totalCents}
          card={pay.isIdle ? null : card}
          approved={approved}
          onFinished={onFinished}
        />
      )}
      <div
        className={`sticky top-16 z-20 text-white ${secondsLeft <= 60 && !approved ? 'bg-alert' : 'bg-ink'}`}
      >
        <p className="page flex min-h-12 items-center justify-center gap-2 text-center">
          {approved ? (
            'These tickets are yours'
          ) : (
            <>
              We are holding your tickets for
              <span
                role="timer"
                aria-label="Time left to pay"
                className="billing min-w-12 text-left text-2xl tabular-nums"
              >
                {formatCountdown(secondsLeft)}
              </span>
            </>
          )}
        </p>
      </div>

      <div className="page grid gap-8 py-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:py-10">
        <section>
          <PageTitle>Checkout</PageTitle>
          <CardForm card={card} onChange={setCard} disabled={busy} />

          <div className="mt-5 space-y-5">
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
                Pay {formatPrice(booking.totalCents)}
              </Button>
              <Button
                variant="quiet"
                className="min-h-12"
                disabled={busy}
                onClick={() => cancel.mutate()}
              >
                {cancel.isPending && <Spinner className="mr-2 size-4" />}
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
