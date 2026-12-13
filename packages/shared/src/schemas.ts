/** Validation rules for request bodies. `satisfies` keeps them in step with the shared types. */
import { z } from 'zod';
import {
  type CreateBookingRequest,
  MAX_TICKETS_PER_BOOKING,
  type PaymentSimulation,
  TIER_CODES,
} from './index.ts';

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
}) satisfies z.ZodType<CreateBookingRequest>;

export const payBookingSchema = z.strictObject({
  simulate: z.enum(['success', 'decline', 'timeout']).default('success'),
}) satisfies z.ZodType<{ simulate: PaymentSimulation }>;

export const redeemQueueSchema = z.strictObject({ queueToken: z.string().min(1).max(1000) });
