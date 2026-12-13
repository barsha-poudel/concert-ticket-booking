import type { BookingDetails, EventDetails } from '@tickets/shared';
import { Button } from '../../components/Button.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { TicketStub } from '../../components/TicketStub.tsx';
import { formatPrice } from '../../lib/format.ts';

interface Props {
  booking: BookingDetails;
  event: EventDetails;
  onDone: () => void;
}

export function ConfirmationPage({ booking, event, onDone }: Props) {
  return (
    <section>
      <PageTitle>You are going to see {event.artist}</PageTitle>
      <p className="mt-2 text-lg">
        {formatPrice(booking.totalCents)} paid. Your booking reference is{' '}
        <strong className="tabular-nums">{booking.id.slice(0, 8).toUpperCase()}</strong>.
      </p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {booking.tickets.map((label) => (
          <TicketStub key={label} label={label} event={event} sold />
        ))}
      </ul>
      <Button className="mt-10" onClick={onDone}>
        Book more tickets
      </Button>
    </section>
  );
}
