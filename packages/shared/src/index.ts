/**
 * The API contract, shared by the backend and the web app.
 * Changing a shape here breaks the type-check on whichever side was not updated.
 */
import { z } from 'zod';

export const MAX_TICKETS_PER_BOOKING = 10;

export const TIER_CODES = ['VIP', 'FRONT_ROW', 'GA'] as const;
export type TierCode = (typeof TIER_CODES)[number];

// --- Requests ---------------------------------------------------------------

export const createBookingSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        tier: z.enum(TIER_CODES),
        quantity: z.int().min(1).max(MAX_TICKETS_PER_BOOKING),
      }),
    )
    .min(1)
    .refine((items) => new Set(items.map((i) => i.tier)).size === items.length, {
      error: 'Each tier can appear only once',
    })
    .refine((items) => items.reduce((sum, i) => sum + i.quantity, 0) <= MAX_TICKETS_PER_BOOKING, {
      error: `A booking can hold at most ${MAX_TICKETS_PER_BOOKING} tickets`,
    }),
});
export type CreateBookingRequest = z.infer<typeof createBookingSchema>;

/** There is no real payment provider, so the buyer chooses how the payment goes. */
export const payBookingSchema = z.strictObject({
  simulate: z.enum(['success', 'decline', 'timeout']).default('success'),
});
export type PaymentSimulation = z.infer<typeof payBookingSchema>['simulate'];

export const redeemQueueSchema = z.strictObject({ queueToken: z.string().min(1).max(1000) });

// --- Responses --------------------------------------------------------------

export interface TierAvailability {
  code: TierCode;
  name: string;
  description: string;
  priceCents: number;
  total: number;
  available: number;
}

export interface EventDetails {
  id: string;
  artist: string;
  tour: string;
  venue: string;
  city: string;
  /** IANA zone, so the UI can show venue time next to the buyer's local time. */
  timeZone: string;
  startsAt: string;
  tiers: TierAvailability[];
}

export type TicketStatus = 'available' | 'held' | 'sold';

export interface TicketSummary {
  tier: TierCode;
  label: string;
  status: TicketStatus;
}

export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'expired';

export type PaymentStatus =
  'processing' | 'declined' | 'capture_pending' | 'captured' | 'void_pending' | 'voided';

export interface BookingDetails {
  id: string;
  eventId: string;
  status: BookingStatus;
  items: { tier: TierCode; quantity: number; unitPriceCents: number }[];
  /** Labels of the tickets this booking owns right now. Empty once a hold is lost. */
  tickets: string[];
  totalCents: number;
  holdExpiresAt: string;
  /** Measured by the server, so a wrong clock on the buyer's device does not matter. */
  holdSecondsLeft: number;
  /** Latest payment attempt, or null before the first one. */
  payment: PaymentStatus | null;
}

export interface QueueStatus {
  /** Everyone with this queue number or lower may enter. The same for all buyers, so cacheable. */
  nowServing: number;
  admittedPerSecond: number;
}

export interface AdmissionPass {
  token: string;
  expiresAt: string;
}

export interface QueueTicket extends QueueStatus {
  /** 0 when the waiting room is unavailable and the buyer was admitted directly. */
  number: number;
  queueToken: string;
  /** Present when the buyer does not have to wait. */
  pass: AdmissionPass | null;
}

export type ErrorCode =
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'NOT_ENOUGH_TICKETS'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'PASS_REQUIRED'
  | 'NOT_YOUR_TURN'
  | 'QUEUE_RESET'
  | 'HOLD_EXPIRED'
  | 'PAYMENT_IN_PROGRESS'
  | 'BOOKING_CLOSED'
  | 'RATE_LIMITED'
  | 'OVERLOADED'
  | 'INTERNAL';

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    requestId: string;
    details?: unknown;
  };
}

/** `details` of a NOT_ENOUGH_TICKETS error. */
export interface ShortageDetails {
  shortages: { tier: TierCode; requested: number; available: number }[];
}

// --- Helpers ----------------------------------------------------------------

const LABEL_PREFIX: Record<TierCode, string> = { VIP: 'VIP', FRONT_ROW: 'FR', GA: 'GA' };

export function ticketLabel(tier: TierCode, number: number): string {
  return `${LABEL_PREFIX[tier]}-${String(number).padStart(3, '0')}`;
}
