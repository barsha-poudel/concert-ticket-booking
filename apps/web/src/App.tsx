import type { EventDetails } from '@tickets/shared';
import { type ComponentType, useEffect } from 'react';
import { BrowserRouter, Link, Route, Routes, useLocation, useParams } from 'react-router';
import { useEvents } from './api/queries.ts';
import { buttonStyle } from './components/Button.tsx';
import { PageTitle } from './components/PageTitle.tsx';
import { SiteHeader } from './components/SiteHeader.tsx';
import { PageSkeleton } from './components/Skeleton.tsx';
import { BookingPage } from './features/booking/BookingPage.tsx';
import { EventPage } from './features/event/EventPage.tsx';
import { HomePage } from './features/home/HomePage.tsx';
import { MyTicketsPage } from './features/tickets/MyTicketsPage.tsx';
import { UserProvider, useUser } from './lib/user.tsx';

export function App() {
  return (
    <BrowserRouter>
      <UserProvider>
        <ScrollToTop />
        <SiteHeader />
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/tickets" element={<MyTicketsPage />} />
          <Route path="/events/:eventId" element={<WithEvent page={EventPage} />} />
          <Route
            path="/events/:eventId/bookings/:bookingId"
            element={<WithEvent page={BookingPage} />}
          />
          <Route path="*" element={<NotFound>This page does not exist</NotFound>} />
        </Routes>
      </UserProvider>
    </BrowserRouter>
  );
}

/** Loads the event named in the URL before showing a page about it. */
function WithEvent({ page: Page }: { page: ComponentType<{ event: EventDetails }> }) {
  const { eventId } = useParams();
  const { userId } = useUser();
  const events = useEvents();
  const event = events.data?.find((e) => e.id === eventId);

  // The key starts the page over for another event or user: new selection, new place in line.
  if (event) return <Page key={`${event.id} ${userId}`} event={event} />;
  if (events.isPending) return <PageSkeleton label="Loading the concert" />;
  return (
    <NotFound>{events.isError ? events.error.message : 'We could not find this concert'}</NotFound>
  );
}

function NotFound({ children }: { children: string }) {
  return (
    <main className="page py-20 text-center">
      <PageTitle>{children}</PageTitle>
      <Link to="/" className={`${buttonStyle.primary} mt-8`}>
        See all concerts
      </Link>
    </main>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again for every new page.
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, and React would call it as a cleanup.
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
