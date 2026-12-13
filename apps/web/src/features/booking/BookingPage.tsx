import { useQuery } from '@tanstack/react-query';
import type { EventDetails } from '@tickets/shared';
import { ApiError, api, type BookingRef } from '../../api/client.ts';
import { Button } from '../../components/Button.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { CheckoutPage } from './CheckoutPage.tsx';
import { ConfirmationPage } from './ConfirmationPage.tsx';

interface Props {
  bookingRef: BookingRef;
  event: EventDetails;
  userId: string;
  onDone: () => void;
}

/** Shows whatever state the server says the booking is in, so a page refresh is always safe. */
export function BookingPage({ bookingRef, event, userId, onDone }: Props) {
  const query = useQuery({
    queryKey: ['booking', bookingRef.bookingId, userId],
    queryFn: () => api.booking(bookingRef, userId),
    retry: (count, error) => count < 3 && error instanceof ApiError && error.isTemporary,
    // While a payment is being sorted out on the server, keep asking for the result.
    refetchInterval: ({ state }) => (state.data?.payment === 'processing' ? 1500 : 15_000),
  });
  const booking = query.data;

  if (!booking) {
    if (query.isPending) return <p className="py-10">Loading your booking…</p>;
    return (
      <Closed title="We could not open this booking" onDone={onDone}>
        {query.error?.message}
      </Closed>
    );
  }
  switch (booking.status) {
    case 'pending':
      return (
        <CheckoutPage
          booking={booking}
          receivedAt={query.dataUpdatedAt}
          event={event}
          userId={userId}
        />
      );
    case 'confirmed':
      return <ConfirmationPage booking={booking} event={event} onDone={onDone} />;
    case 'cancelled':
      return (
        <Closed title="Tickets released" onDone={onDone}>
          Your tickets are available to others again. You were not charged.
        </Closed>
      );
    case 'expired':
      return (
        <Closed title="Your hold has expired" onDone={onDone}>
          The 5 minutes ran out, so the tickets went back on sale. You were not charged.
        </Closed>
      );
  }
}

function Closed(props: { title: string; children: React.ReactNode; onDone: () => void }) {
  return (
    <section className="mx-auto max-w-2xl py-10">
      <PageTitle>{props.title}</PageTitle>
      <p className="mt-3 mb-8 text-lg">{props.children}</p>
      <Button onClick={props.onDone}>Choose tickets again</Button>
    </section>
  );
}
