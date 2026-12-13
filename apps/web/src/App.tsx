import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from './api/client.ts';
import { Button } from './components/Button.tsx';
import { EventHeader } from './components/EventHeader.tsx';
import { Notice } from './components/Notice.tsx';
import { BookingPage } from './features/booking/BookingPage.tsx';
import { CatalogPage } from './features/catalog/CatalogPage.tsx';
import { loadUserId, saveUserId } from './lib/session.ts';

const bookingInUrl = () => new URLSearchParams(location.search).get('booking');

export function App() {
  const [userId, setUserId] = useState(loadUserId);
  const [bookingId, setBookingId] = useState(bookingInUrl);
  const queryClient = useQueryClient();
  const events = useQuery({ queryKey: ['events'], queryFn: api.events, refetchInterval: 5000 });

  // Kept in the URL, so refreshing the page returns to the booking and its countdown.
  const openBooking = (id: string | null) => {
    history.replaceState(null, '', id ? `?booking=${id}` : location.pathname);
    setBookingId(id);
    queryClient.invalidateQueries({ queryKey: ['events'] });
    window.scrollTo(0, 0);
  };

  const event = events.data?.[0];
  if (!event) {
    return (
      <main className="mx-auto max-w-xl px-4 py-20">
        {events.isError ? (
          <Notice tone="problem" title="We could not load the event">
            <p>{events.error.message}</p>
            <Button variant="quiet" onClick={() => events.refetch()}>
              Try again
            </Button>
          </Notice>
        ) : (
          <p>{events.isPending ? 'Loading…' : 'No events are on sale right now.'}</p>
        )}
      </main>
    );
  }

  return (
    <>
      <EventHeader
        event={event}
        userId={userId}
        compact={bookingId !== null}
        onUserChange={(next) => {
          saveUserId(next);
          setUserId(next);
          openBooking(null);
        }}
      />
      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        {bookingId ? (
          <BookingPage
            bookingRef={{ eventId: event.id, bookingId }}
            event={event}
            userId={userId}
            onDone={() => openBooking(null)}
          />
        ) : (
          <CatalogPage
            key={userId}
            event={event}
            userId={userId}
            onReserved={(booking) => openBooking(booking.id)}
          />
        )}
      </main>
    </>
  );
}
