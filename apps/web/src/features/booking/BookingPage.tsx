import { useQuery } from '@tanstack/react-query';
import type { EventDetails } from '@tickets/shared';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError, api } from '../../api/client.ts';
import { buttonStyle } from '../../components/Button.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { PageSkeleton } from '../../components/Skeleton.tsx';
import { useUser } from '../../lib/user.tsx';
import { CheckoutPage } from './CheckoutPage.tsx';
import { ConfirmationPage } from './ConfirmationPage.tsx';

/** Shows whatever state the server says the booking is in, so a page refresh is always safe. */
export function BookingPage({ event }: { event: EventDetails }) {
  const { bookingId = '' } = useParams();
  const { userId } = useUser();
  const query = useQuery({
    queryKey: ['booking', bookingId, userId],
    queryFn: () => api.booking({ eventId: event.id, bookingId }, userId),
    retry: (count, error) => count < 3 && error instanceof ApiError && error.isTemporary,
    // While a payment is being sorted out on the server, keep asking for the result.
    refetchInterval: ({ state }) => (state.data?.payment === 'processing' ? 1500 : 15_000),
  });
  const booking = query.data;

  // Someone who was just paying first sees that it worked. Opening a paid booking skips that.
  const [inCheckout, setInCheckout] = useState(false);
  const leaveCheckout = useCallback(() => setInCheckout(false), []);
  const pending = booking?.status === 'pending';
  useEffect(() => {
    if (pending) setInCheckout(true);
  }, [pending]);

  if (!booking) {
    if (query.isPending) return <PageSkeleton label="Loading your booking" />;
    return (
      <Closed event={event} title="We could not open this booking">
        {query.error?.message}
      </Closed>
    );
  }
  if (pending || (inCheckout && booking.status === 'confirmed')) {
    return (
      <CheckoutPage
        booking={booking}
        receivedAt={query.dataUpdatedAt}
        event={event}
        onFinished={leaveCheckout}
      />
    );
  }
  switch (booking.status) {
    case 'confirmed':
      return <ConfirmationPage booking={booking} event={event} />;
    case 'cancelled':
      return (
        <Closed event={event} title="Tickets released">
          Your tickets are available to others again. You were not charged.
        </Closed>
      );
    case 'expired':
      return (
        <Closed event={event} title="Your hold has expired">
          The 5 minutes ran out, so the tickets went back on sale. You were not charged.
        </Closed>
      );
  }
}

function Closed(props: { event: EventDetails; title: string; children: ReactNode }) {
  return (
    <main className="page py-16 text-center">
      <PageTitle>{props.title}</PageTitle>
      <p className="mx-auto mt-3 mb-8 max-w-lg text-lg">{props.children}</p>
      <Link to={`/events/${props.event.id}`} className={buttonStyle.primary}>
        Choose tickets again
      </Link>
    </main>
  );
}
