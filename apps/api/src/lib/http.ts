import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppError } from '../errors.ts';

export function parse<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new AppError('VALIDATION_FAILED', 'The request is not valid', z.flattenError(result.error));
}

const userIdSchema = z.string().regex(/^[\w-]{1,64}$/);

/**
 * Users are mocked, as the brief allows: the client simply says who it is. With real accounts this
 * function would read the user from a verified session, and nothing else would change.
 */
export function requireUser(request: FastifyRequest): string {
  const result = userIdSchema.safeParse(request.headers['x-user-id']);
  if (!result.success)
    throw new AppError('VALIDATION_FAILED', 'A valid X-User-Id header is required');
  return result.data;
}

const keySchema = z.string().min(8).max(100);

export function requireIdempotencyKey(request: FastifyRequest): string {
  const result = keySchema.safeParse(request.headers['idempotency-key']);
  if (!result.success) {
    throw new AppError(
      'VALIDATION_FAILED',
      'An Idempotency-Key header (8-100 characters) is required',
    );
  }
  return result.data;
}

export const eventParams = z.object({ eventId: z.string().min(1).max(100) });
export const bookingParams = eventParams.extend({ bookingId: z.uuid() });
