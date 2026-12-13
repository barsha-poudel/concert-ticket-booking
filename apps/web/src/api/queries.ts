import { useQuery } from '@tanstack/react-query';
import { api } from './client.ts';

const REFRESH_MS = 5000;

export const useEvents = () =>
  useQuery({ queryKey: ['events'], queryFn: api.events, refetchInterval: REFRESH_MS });

export const useCountries = () =>
  useQuery({ queryKey: ['countries'], queryFn: api.countries, staleTime: Infinity });

export const useTickets = (eventId: string) =>
  useQuery({
    queryKey: ['tickets', eventId],
    queryFn: () => api.tickets(eventId),
    refetchInterval: REFRESH_MS,
  });

export const useMyBookings = (userId: string) =>
  useQuery({ queryKey: ['my-bookings', userId], queryFn: () => api.myBookings(userId) });
