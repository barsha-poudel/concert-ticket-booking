import type { BookingDetails, EventDetails } from '@tickets/shared';
import { Link } from 'react-router';
import { buttonStyle } from '../../components/Button.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { formatPrice } from '../../lib/format.ts';
import { MobileTicket } from './MobileTicket.tsx';

interface Props {
  booking: BookingDetails;
  event: EventDetails;
}

export function ConfirmationPage({ booking, event }: Props) {
  return (
    <main className="min-h-[calc(100vh-4rem)] bg-panel">
      <div className="page py-10">
        <PageTitle>You are going to see {event.artist}</PageTitle>
        <p className="mt-3 text-lg">
          {formatPrice(booking.totalCents)} paid. Booking reference{' '}
          <strong>{booking.id.slice(0, 8).toUpperCase()}</strong>.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link to="/tickets" className={buttonStyle.quiet}>
            See all my tickets
          </Link>
          <Link to="/" className={buttonStyle.quiet}>
            Find more concerts
          </Link>
        </div>
        <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {booking.tickets.map((label) => (
            <MobileTicket key={label} label={label} booking={booking} event={event} />
          ))}
        </ul>
      </div>
    </main>
  );
}
