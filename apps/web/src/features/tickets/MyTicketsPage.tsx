import type { BookingDetails, EventDetails } from '@tickets/shared';
import { Link } from 'react-router';
import { useEvents, useMyBookings } from '../../api/queries.ts';
import { Button, buttonStyle } from '../../components/Button.tsx';
import { Notice } from '../../components/Notice.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { Block, Loading } from '../../components/Skeleton.tsx';
import { formatCountdown, formatDateTime, plural } from '../../lib/format.ts';
import { useUser } from '../../lib/user.tsx';
import { useCountdown } from '../booking/useCountdown.ts';

export function MyTicketsPage() {
  const { userId } = useUser();
  const events = useEvents();
  const bookings = useMyBookings(userId);
  const error = bookings.error ?? events.error;

  return (
    <main className="min-h-[calc(100vh-4rem)] bg-panel">
      <div className="page max-w-4xl py-10">
        <PageTitle>My tickets</PageTitle>
        {bookings.data && events.data ? (
          <BookingList
            bookings={bookings.data}
            events={events.data}
            receivedAt={bookings.dataUpdatedAt}
          />
        ) : error ? (
          <div className="mt-8">
            <Notice tone="problem" title="We could not load your tickets">
              <p className="mb-3">{error.message}</p>
              <Button variant="quiet" onClick={() => bookings.refetch()}>
                Try again
              </Button>
            </Notice>
          </div>
        ) : (
          <Loading label="Loading your tickets">
            <Block className="mt-8 h-40" />
            <Block className="mt-4 h-40" />
          </Loading>
        )}
      </div>
    </main>
  );
}

interface ListProps {
  bookings: BookingDetails[];
  events: EventDetails[];
  receivedAt: number;
}

function BookingList({ bookings, events, receivedAt }: ListProps) {
  if (bookings.length === 0) {
    return (
      <div className="mt-8 rounded-lg bg-white px-6 py-14 text-center">
        <p className="text-lg font-bold">No tickets yet</p>
        <p className="mt-1 mb-6 text-mute">Tickets you buy will show up here.</p>
        <Link to="/" className={buttonStyle.primary}>
          Find a concert
        </Link>
      </div>
    );
  }
  return (
    <ul className="mt-8 space-y-4">
      {bookings.map((booking) => {
        const event = events.find((e) => e.id === booking.eventId);
        return (
          event && (
            <BookingRow key={booking.id} booking={booking} event={event} receivedAt={receivedAt} />
          )
        );
      })}
    </ul>
  );
}

interface RowProps {
  booking: BookingDetails;
  event: EventDetails;
  receivedAt: number;
}

function BookingRow({ booking, event, receivedAt }: RowProps) {
  const secondsLeft = useCountdown(booking.holdSecondsLeft, receivedAt);
  const paid = booking.status === 'confirmed';
  const url = `/events/${event.id}/bookings/${booking.id}`;

  return (
    <li className="overflow-hidden rounded-lg border border-rule bg-white sm:flex">
      <img
        src={event.imageUrl}
        alt=""
        className="h-32 w-full object-cover sm:h-auto sm:w-48 sm:shrink-0"
      />
      <div className="flex flex-1 flex-wrap items-center gap-x-6 gap-y-4 p-5">
        <div className="min-w-0 flex-[1_1_14rem]">
          <h2 className="billing text-2xl">{event.artist}</h2>
          <p className="mt-1">{formatDateTime(event.startsAt, event.timeZone)}</p>
          <p className="text-mute">
            {event.venue}, {event.city}
          </p>
          <p className="mt-2 font-semibold">
            {plural(booking.tickets.length, 'ticket')}: {booking.tickets.join(', ')}
          </p>
        </div>
        {paid ? (
          <Link to={url} className={buttonStyle.quiet}>
            Show tickets
          </Link>
        ) : (
          <div className="text-center">
            <p className="mb-2 text-sm font-semibold text-alert">
              On hold for {formatCountdown(secondsLeft)}
            </p>
            <Link to={url} className={buttonStyle.primary}>
              Pay now
            </Link>
          </div>
        )}
      </div>
    </li>
  );
}
