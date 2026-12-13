import type {
  AdmissionPass,
  ApiErrorBody,
  BookingDetails,
  Country,
  CreateBookingRequest,
  ErrorCode,
  EventDetails,
  PaymentSimulation,
  QueueStatus,
  QueueTicket,
  TicketSummary,
} from '@tickets/shared';

export class ApiError extends Error {
  readonly code: ErrorCode | 'NETWORK';
  readonly details: unknown;

  constructor(code: ErrorCode | 'NETWORK', message: string, details?: unknown) {
    super(message);
    this.code = code;
    this.details = details;
  }

  /** True when the server gave no verdict, so sending the same request again makes sense. */
  get isTemporary(): boolean {
    return this.code === 'NETWORK' || this.code === 'OVERLOADED' || this.code === 'INTERNAL';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  userId?: string;
  headers?: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', userId, headers, body, signal } = options;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      signal: signal ?? null,
      headers: {
        ...(userId && { 'x-user-id': userId }),
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError('NETWORK', 'We could not reach the server. Check your connection.');
  }

  const data = await response.json().catch(() => null);
  if (response.ok && data !== null) return data as T;
  const failure = (data as ApiErrorBody | null)?.error;
  throw failure
    ? new ApiError(failure.code, failure.message, failure.details)
    : new ApiError('OVERLOADED', 'The server is having trouble. Please try again.');
}

const event = (eventId: string) => `/events/${encodeURIComponent(eventId)}`;

export interface BookingRef {
  eventId: string;
  bookingId: string;
}

export const api = {
  countries: () => request<{ countries: Country[] }>('/countries').then((r) => r.countries),
  events: () => request<{ events: EventDetails[] }>('/events').then((r) => r.events),
  tickets: (eventId: string) =>
    request<{ tickets: TicketSummary[] }>(`${event(eventId)}/tickets`).then((r) => r.tickets),

  queueStatus: (eventId: string, signal: AbortSignal) =>
    request<QueueStatus>(`${event(eventId)}/queue`, { signal }),
  joinQueue: (eventId: string, userId: string, signal: AbortSignal) =>
    request<QueueTicket>(`${event(eventId)}/queue`, { method: 'POST', userId, signal }),
  redeemTurn: (eventId: string, userId: string, queueToken: string, signal: AbortSignal) =>
    request<AdmissionPass>(`${event(eventId)}/queue/pass`, {
      method: 'POST',
      userId,
      body: { queueToken },
      signal,
    }),

  reserve: (
    eventId: string,
    userId: string,
    items: CreateBookingRequest['items'],
    pass: string,
    idempotencyKey: string,
    signal: AbortSignal,
  ) =>
    request<BookingDetails>(`${event(eventId)}/bookings`, {
      method: 'POST',
      userId,
      headers: { 'x-admission-pass': pass, 'idempotency-key': idempotencyKey },
      body: { items },
      signal,
    }),
  myBookings: (userId: string) =>
    request<{ bookings: BookingDetails[] }>('/bookings', { userId }).then((r) => r.bookings),
  booking: ({ eventId, bookingId }: BookingRef, userId: string) =>
    request<BookingDetails>(`${event(eventId)}/bookings/${bookingId}`, { userId }),
  pay: ({ eventId, bookingId }: BookingRef, userId: string, simulate: PaymentSimulation) =>
    request<BookingDetails>(`${event(eventId)}/bookings/${bookingId}/payment`, {
      method: 'POST',
      userId,
      body: { simulate },
    }),
  cancel: ({ eventId, bookingId }: BookingRef, userId: string) =>
    request<BookingDetails>(`${event(eventId)}/bookings/${bookingId}`, {
      method: 'DELETE',
      userId,
    }),
};
